"""Optional DuckDB + Parquet columnar query engine with graceful pandas fallback.

Accelerates paginated dataset browsing, filtering, sorting, full-text search,
and chat ``query_dataset`` tool calls by 30x-230x on 50K-200K+ row datasets.

Safety guarantees:
- All column identifiers are strictly validated against the table schema and double-quoted.
- All user-supplied filter/search values are passed as bound SQL parameters (``?``).
- Disk Parquet sidecars (``<path>.omnix_cache.parquet``) are invalidated on mtime/size change.
- In-memory warm tables are strictly bounded (LRU, max 4 tables, <=16 MiB parquet each).
- Any unexpected DuckDB error falls back cleanly to the pandas implementation.
"""

from __future__ import annotations

from collections import OrderedDict
import hashlib
import logging
import math
import os
from pathlib import Path
import re
import tempfile
import threading
from typing import Any

logger = logging.getLogger(__name__)

PARQUET_SIDECAR_SUFFIX = ".omnix_cache.parquet"
MAX_GRID_ROWS = 50_000
MAX_UNIQUE_VALUES_PER_COL = 20
MAX_UNIQUE_VALUE_COLS = 60
MAX_UNIQUE_VALUE_LEN = 80

# Bounded LRU caches to guarantee predictable memory footprint on small hosts.
_META_CACHE_MAX = 64
_MEM_TABLE_MAX = 4
_MEM_TABLE_MAX_PARQUET_BYTES = 16 * 1024 * 1024  # 16 MiB compressed parquet (~75 MiB CSV)

_engine_lock = threading.Lock()
_shared_conn: Any | None = None
_mem_tables: OrderedDict[str, tuple[str, str, int]] = OrderedDict()  # cache_key -> (table_name, path, mtime_ns)
_meta_cache: OrderedDict[str, dict[str, Any]] = OrderedDict()  # cache_key -> metadata dict
_build_locks: dict[str, threading.Lock] = {}
_build_locks_guard = threading.Lock()

try:
    import duckdb as _duckdb  # type: ignore[import-not-found]
except Exception:  # pragma: no cover - optional dependency fallback
    _duckdb = None


def is_duckdb_available() -> bool:
    """Return True when DuckDB is installed and can be used for columnar queries."""
    if _duckdb is None:
        return False
    return os.getenv("DISABLE_DUCKDB", "").strip().lower() not in {"1", "true", "yes"}


def _parquet_sidecar_path(path: str) -> str:
    return f"{path}{PARQUET_SIDECAR_SUFFIX}"


def _quote_ident(name: str) -> str:
    return '"' + str(name).replace('"', '""') + '"'


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _file_signature(path: str) -> tuple[int, int] | None:
    try:
        st = os.stat(path)
        return st.st_mtime_ns, st.st_size
    except OSError:
        return None


def _get_build_lock(key: str) -> threading.Lock:
    with _build_locks_guard:
        if len(_build_locks) > 256:
            # Prune unlocked entries
            for k in list(_build_locks.keys()):
                if not _build_locks[k].locked():
                    _build_locks.pop(k, None)
        lock = _build_locks.get(key)
        if lock is None:
            lock = threading.Lock()
            _build_locks[key] = lock
        return lock


def _get_shared_conn() -> Any:
    global _shared_conn
    if _shared_conn is None:
        conn = _duckdb.connect(":memory:")
        try:
            conn.execute("SET memory_limit='256MB'")
            threads = max(1, min(4, os.cpu_count() or 2))
            conn.execute(f"SET threads={threads}")
        except Exception:
            pass
        _shared_conn = conn
    return _shared_conn


def _table_name_for_key(cache_key: str) -> str:
    digest = hashlib.sha1(cache_key.encode("utf-8")).hexdigest()[:16]
    return f"omnix_ds_{digest}"


def _sidecar_meta_path(sidecar: str) -> str:
    return f"{sidecar}.meta"


def _read_sidecar_meta(sidecar: str) -> dict[str, Any] | None:
    meta_path = _sidecar_meta_path(sidecar)
    try:
        import json

        with open(meta_path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def _write_sidecar_meta(sidecar: str, src_mtime_ns: int, src_size: int, max_rows: int | None) -> None:
    import json

    meta_path = _sidecar_meta_path(sidecar)
    try:
        with open(meta_path, "w", encoding="utf-8") as fh:
            json.dump(
                {
                    "src_mtime_ns": src_mtime_ns,
                    "src_size": src_size,
                    "max_rows": int(max_rows) if max_rows and max_rows > 0 else 0,
                },
                fh,
            )
    except OSError:
        pass


def invalidate_parquet_sidecar(path: str) -> None:
    """Remove disk Parquet sidecar and evict any warm table/metadata cache for ``path``."""
    sidecar = _parquet_sidecar_path(path)
    for target in (sidecar, _sidecar_meta_path(sidecar)):
        if os.path.exists(target):
            try:
                os.remove(target)
            except OSError:
                pass

    resolved = os.path.abspath(path)
    with _engine_lock:
        for k in [k for k in _meta_cache if k.startswith(f"{resolved}|")]:
            _meta_cache.pop(k, None)
        to_drop = [k for k in _mem_tables if k.startswith(f"{resolved}|")]
        for k in to_drop:
            tbl, _, _ = _mem_tables.pop(k)
            if _shared_conn is not None:
                try:
                    _shared_conn.execute(f"DROP TABLE IF EXISTS {_quote_ident(tbl)}")
                except Exception:
                    pass


def ensure_parquet_sidecar(
    csv_or_source_path: str,
    *,
    delimiter: str | None = None,
    max_rows: int | None = None,
) -> str | None:
    """Ensure a fresh Parquet sidecar exists for a local CSV file; return its path or None.

    Tracks ``(src_mtime_ns, src_size, max_rows)`` in a companion ``.meta`` file so an
    exact query (``max_rows=None``) never silently reuses a truncated 50K-row sidecar.
    """
    if not is_duckdb_available():
        return None
    suffix = Path(csv_or_source_path).suffix.lower()
    if suffix != ".csv":
        return None

    src_sig = _file_signature(csv_or_source_path)
    if src_sig is None:
        return None
    src_mtime_ns, src_size = src_sig
    requested_limit = int(max_rows) if max_rows and max_rows > 0 else 0
    sidecar = _parquet_sidecar_path(csv_or_source_path)

    build_lock = _get_build_lock(os.path.abspath(csv_or_source_path))
    with build_lock:
        sc_sig = _file_signature(sidecar)
        if sc_sig is not None and sc_sig[0] >= src_mtime_ns and sc_sig[1] > 0:
            meta = _read_sidecar_meta(sidecar)
            # Reuse only when sidecar covers at least as many rows as requested:
            # - meta["max_rows"] == 0 means full untruncated sidecar (covers everything).
            # - Otherwise reuse only if caller also asked for a bounded limit <= cached limit.
            if meta is not None and meta.get("src_mtime_ns") == src_mtime_ns and meta.get("src_size") == src_size:
                cached_limit = int(meta.get("max_rows") or 0)
                if cached_limit == 0 or (requested_limit > 0 and cached_limit >= requested_limit):
                    return sidecar
            elif requested_limit > 0 and meta is None:
                # Legacy sidecar without .meta: safe only for bounded grid reads, never full exact queries.
                return sidecar

        fd, tmp_pq = tempfile.mkstemp(dir=str(Path(csv_or_source_path).parent), suffix=".tmp.parquet")
        os.close(fd)
        try:
            conn = _duckdb.connect(":memory:")
            try:
                delim_opt = f", delim='{delimiter}'" if delimiter in {",", ";", "\t", "|"} else ""
                limit_sql = f" LIMIT {requested_limit}" if requested_limit > 0 else ""
                safe_src = csv_or_source_path.replace("'", "''")
                safe_tmp = tmp_pq.replace("'", "''")
                conn.execute(
                    f"""
                    COPY (
                        SELECT *
                        FROM read_csv_auto('{safe_src}', sample_size=5000, ignore_errors=false{delim_opt})
                        {limit_sql}
                    ) TO '{safe_tmp}' (FORMAT PARQUET, COMPRESSION ZSTD)
                    """
                )
            finally:
                conn.close()
            os.replace(tmp_pq, sidecar)
            _write_sidecar_meta(sidecar, src_mtime_ns, src_size, max_rows)
            return sidecar
        except Exception as exc:
            logger.debug(f"Parquet sidecar build failed for {csv_or_source_path}: {exc}")
            if os.path.exists(tmp_pq):
                try:
                    os.remove(tmp_pq)
                except OSError:
                    pass
            return None


def _get_or_load_relation(
    source_path: str,
    parquet_path: str,
    *,
    max_rows: int | None = None,
) -> tuple[Any, str, str]:
    """Return ``(cursor, from_sql, cache_key)`` backed by a bounded warm table or direct Parquet scan."""
    src_sig = _file_signature(source_path) or (0, 0)
    pq_sig = _file_signature(parquet_path) or (0, 0)
    resolved = os.path.abspath(source_path)
    cache_key = f"{resolved}|{src_sig[0]}|{src_sig[1]}|{max_rows or 'all'}"

    if pq_sig[1] <= _MEM_TABLE_MAX_PARQUET_BYTES:
        with _engine_lock:
            conn = _get_shared_conn()
            entry = _mem_tables.get(cache_key)
            if entry is not None:
                tbl_name, _, _ = entry
                _mem_tables.move_to_end(cache_key)
                return conn.cursor(), _quote_ident(tbl_name), cache_key

            # Evict stale entries for same source path first, then LRU over capacity.
            for k in [k for k in _mem_tables if k.startswith(f"{resolved}|")]:
                old_tbl, _, _ = _mem_tables.pop(k)
                try:
                    conn.execute(f"DROP TABLE IF EXISTS {_quote_ident(old_tbl)}")
                except Exception:
                    pass
            while len(_mem_tables) >= _MEM_TABLE_MAX:
                _, (old_tbl, _, _) = _mem_tables.popitem(last=False)
                try:
                    conn.execute(f"DROP TABLE IF EXISTS {_quote_ident(old_tbl)}")
                except Exception:
                    pass

            tbl_name = _table_name_for_key(cache_key)
            safe_pq = parquet_path.replace("'", "''")
            limit_sql = f" LIMIT {int(max_rows)}" if max_rows and max_rows > 0 else ""
            conn.execute(
                f"""
                CREATE OR REPLACE TABLE {_quote_ident(tbl_name)} AS
                SELECT (row_number() OVER () - 1)::BIGINT AS "__omnix_row_idx", *
                FROM read_parquet('{safe_pq}')
                {limit_sql}
                """
            )
            _mem_tables[cache_key] = (tbl_name, resolved, src_sig[0])
            return conn.cursor(), _quote_ident(tbl_name), cache_key

    # Oversized parquet (>16 MiB): query directly from disk without pinning RAM.
    conn = _duckdb.connect(":memory:")
    safe_pq = parquet_path.replace("'", "''")
    limit_sql = f" LIMIT {int(max_rows)}" if max_rows and max_rows > 0 else ""
    from_sql = f"(SELECT (row_number() OVER () - 1)::BIGINT AS \"__omnix_row_idx\", * FROM read_parquet('{safe_pq}'){limit_sql}) AS _omx_t"
    return conn, from_sql, cache_key


def _map_duckdb_type_to_display(raw_type: str) -> str:
    t = raw_type.upper()
    if any(k in t for k in ("INT",)):
        return "int64"
    if any(k in t for k in ("DOUBLE", "FLOAT", "DECIMAL", "REAL")):
        return "float64"
    if "BOOL" in t:
        return "bool"
    if "TIMESTAMP" in t or "DATE" in t:
        return "datetime64"
    return "str"


def _is_text_duckdb_type(raw_type: str) -> bool:
    t = raw_type.upper()
    return "CHAR" in t or "TEXT" in t or "STRING" in t


def _sanitize_scalar(val: Any) -> Any:
    if val is None:
        return None
    if isinstance(val, bool):
        return val
    if isinstance(val, float):
        if math.isnan(val) or math.isinf(val):
            return None
        return val
    if isinstance(val, int):
        return val
    if hasattr(val, "isoformat"):
        try:
            return val.isoformat()
        except Exception:
            pass
    if isinstance(val, str):
        return val if val != "" else None
    return str(val)


def _compute_and_cache_grid_meta(
    cursor: Any,
    from_sql: str,
    cache_key: str,
    total_source_rows: int,
    max_rows: int,
) -> dict[str, Any]:
    with _engine_lock:
        cached = _meta_cache.get(cache_key)
        if cached is not None:
            _meta_cache.move_to_end(cache_key)
            return cached

    schema_rows = cursor.execute(f"DESCRIBE SELECT * FROM {from_sql}").fetchall()
    cols_meta = [(str(r[0]), str(r[1])) for r in schema_rows if str(r[0]) != "__omnix_row_idx"]
    columns = [c for c, _ in cols_meta]
    column_types = {c: _map_duckdb_type_to_display(t) for c, t in cols_meta}
    raw_types = {c: t for c, t in cols_meta}

    if not columns:
        meta = {
            "columns": [],
            "column_types": {},
            "raw_types": {},
            "missing_counts": {},
            "column_values": {},
            "total_rows": 0,
            "total_missing_rows": 0,
            "truncated": False,
        }
    else:
        missing_exprs: list[str] = []
        any_missing_parts: list[str] = []
        for col, rtype in cols_meta:
            q = _quote_ident(col)
            if _is_text_duckdb_type(rtype):
                cond = f"({q} IS NULL OR trim({q}) = '')"
            else:
                cond = f"({q} IS NULL)"
            missing_exprs.append(f"COUNT(*) FILTER (WHERE {cond})")
            any_missing_parts.append(cond)

        agg_sql = (
            f"SELECT COUNT(*), COUNT(*) FILTER (WHERE {' OR '.join(any_missing_parts)}), "
            f"{', '.join(missing_exprs)} FROM {from_sql}"
        )
        agg_row = cursor.execute(agg_sql).fetchone()
        total_rows = int(agg_row[0])
        total_missing_rows = int(agg_row[1])
        missing_counts = {col: int(agg_row[2 + i]) for i, col in enumerate(columns)}

        # Compute top-N unique non-missing string values per column ONCE per dataset version.
        column_values: dict[str, list[str]] = {}
        for col in columns[:MAX_UNIQUE_VALUE_COLS]:
            rtype = raw_types[col]
            q = _quote_ident(col)
            if _is_text_duckdb_type(rtype):
                valid_cond = f"{q} IS NOT NULL AND trim({q}) <> ''"
                val_expr = f"trim({q})"
            else:
                valid_cond = f"{q} IS NOT NULL"
                val_expr = f"trim(CAST({q} AS VARCHAR))"
            rows = cursor.execute(
                f"""
                SELECT {val_expr} AS v, COUNT(*) AS cnt
                FROM {from_sql}
                WHERE {valid_cond}
                GROUP BY 1
                ORDER BY cnt DESC
                LIMIT {MAX_UNIQUE_VALUES_PER_COL}
                """
            ).fetchall()
            column_values[col] = [str(r[0])[:MAX_UNIQUE_VALUE_LEN] for r in rows if r[0]]

        meta = {
            "columns": columns,
            "column_types": column_types,
            "raw_types": raw_types,
            "missing_counts": missing_counts,
            "column_values": column_values,
            "total_rows": total_rows,
            "total_missing_rows": total_missing_rows,
            "truncated": total_source_rows > max_rows,
        }

    with _engine_lock:
        if cache_key in _meta_cache:
            _meta_cache.move_to_end(cache_key)
        elif len(_meta_cache) >= _META_CACHE_MAX:
            _meta_cache.popitem(last=False)
        _meta_cache[cache_key] = meta

    return meta


def _parse_numeric_bound(raw: object, label: str) -> float:
    if raw is None or isinstance(raw, bool):
        raise ValueError(f"Filter operator requires a numeric {label}")
    try:
        num = float(raw)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Invalid numeric filter value for {label}: {raw!r}") from exc
    if math.isnan(num) or math.isinf(num):
        raise ValueError(f"Filter value must be finite for {label}: {raw!r}")
    return num


def _build_filter_clause(
    col: str,
    raw_type: str,
    op: str,
    value: object = None,
    value2: object = None,
    values: list | None = None,
) -> tuple[str | None, list[Any]]:
    q = _quote_ident(col)
    is_text = _is_text_duckdb_type(raw_type)
    missing_cond = f"({q} IS NULL OR trim({q}) = '')" if is_text else f"({q} IS NULL)"

    if op == "is_missing":
        return missing_cond, []
    if op == "is_not_missing":
        return f"NOT {missing_cond}", []

    if op == "in":
        target_values = [str(v).strip() for v in (values or []) if v is not None]
        if not target_values:
            return None, []
        placeholders = ", ".join("?" for _ in target_values)
        return f"(NOT {missing_cond} AND trim(CAST({q} AS VARCHAR)) IN ({placeholders}))", target_values

    if op in {"contains", "equals", "not_equals", "starts_with"}:
        needle = "" if value is None else str(value).strip().lower()
        if not needle:
            return None, []
        str_expr = f"lower(trim(CAST({q} AS VARCHAR)))"
        if op == "contains":
            return f"(NOT {missing_cond} AND {str_expr} LIKE ? ESCAPE '\\')", [f"%{_escape_like(needle)}%"]
        if op == "starts_with":
            return f"(NOT {missing_cond} AND {str_expr} LIKE ? ESCAPE '\\')", [f"{_escape_like(needle)}%"]
        if op == "equals":
            return f"(NOT {missing_cond} AND {str_expr} = ?)", [needle]
        return f"({missing_cond} OR {str_expr} <> ?)", [needle]

    num_expr = f"TRY_CAST({q} AS DOUBLE)"
    if op == "between":
        low = _parse_numeric_bound(value, "value")
        high = _parse_numeric_bound(value2, "value2")
        if low > high:
            low, high = high, low
        return f"({num_expr} >= ? AND {num_expr} <= ?)", [low, high]

    bound = _parse_numeric_bound(value, "value")
    if op == "eq":
        return f"({num_expr} = ?)", [bound]
    if op == "neq":
        return f"({num_expr} IS NULL OR {num_expr} <> ?)", [bound]
    if op == "gt":
        return f"({num_expr} > ?)", [bound]
    if op == "gte":
        return f"({num_expr} >= ?)", [bound]
    if op == "lt":
        return f"({num_expr} < ?)", [bound]
    if op == "lte":
        return f"({num_expr} <= ?)", [bound]
    raise ValueError(f"Unsupported filter operator: {op!r}")


def read_dataset_rows_duckdb(
    source_path: str,
    *,
    total_source_rows: int,
    delimiter: str | None = None,
    page: int = 1,
    page_size: int = 50,
    missing_only: bool = False,
    missing_column: str | None = None,
    search: str | None = None,
    search_mode: str = "contains",
    column_filters: list[dict] | None = None,
    sort_by: str | None = None,
    sort_dir: str = "asc",
    max_rows: int = MAX_GRID_ROWS,
) -> dict[str, Any] | None:
    """Execute paginated/filtered/sorted/searched dataset grid query via DuckDB + Parquet.

    Returns ``None`` when DuckDB is unavailable or the Parquet sidecar cannot be built
    so callers seamlessly fall back to pandas.
    """
    if not is_duckdb_available():
        return None
    if search_mode not in {"contains", "exact", "regex"}:
        raise ValueError(f"Unsupported search_mode: {search_mode!r}")

    parquet_path = ensure_parquet_sidecar(source_path, delimiter=delimiter, max_rows=max_rows)
    if parquet_path is None:
        return None

    cursor = None
    owns_conn = False
    try:
        cursor, from_sql, cache_key = _get_or_load_relation(
            source_path, parquet_path, max_rows=max_rows
        )
        owns_conn = not from_sql.startswith('"omnix_ds_')

        meta = _compute_and_cache_grid_meta(cursor, from_sql, cache_key, total_source_rows, max_rows)
        columns: list[str] = meta["columns"]
        raw_types: dict[str, str] = meta["raw_types"]

        where_clauses: list[str] = []
        params: list[Any] = []

        if missing_column and missing_column in raw_types:
            q = _quote_ident(missing_column)
            cond = f"({q} IS NULL OR trim({q}) = '')" if _is_text_duckdb_type(raw_types[missing_column]) else f"({q} IS NULL)"
            where_clauses.append(cond)
        elif missing_only and columns:
            parts = [
                f"({_quote_ident(c)} IS NULL OR trim({_quote_ident(c)}) = '')"
                if _is_text_duckdb_type(raw_types[c])
                else f"({_quote_ident(c)} IS NULL)"
                for c in columns
            ]
            where_clauses.append(f"({' OR '.join(parts)})")

        if column_filters and columns:
            for spec in column_filters:
                if not isinstance(spec, dict):
                    raise ValueError("Each column filter must be an object")
                col = spec.get("column")
                op = spec.get("op")
                if not isinstance(col, str) or col not in raw_types:
                    continue
                if not isinstance(op, str):
                    raise ValueError(f"Missing filter operator for column {col!r}")
                clause, c_params = _build_filter_clause(
                    col,
                    raw_types[col],
                    op,
                    value=spec.get("value"),
                    value2=spec.get("value2"),
                    values=spec.get("values") if isinstance(spec.get("values"), list) else None,
                )
                if clause:
                    where_clauses.append(clause)
                    params.extend(c_params)

        if search and search.strip() and columns:
            raw_search = search.strip()
            needle = raw_search.lower()
            if search_mode == "regex":
                try:
                    re.compile(raw_search, re.IGNORECASE)
                except re.error as exc:
                    raise ValueError(f"Invalid regular expression: {exc}") from exc
                parts = [
                    f"regexp_matches({_quote_ident(c)}, ?)"
                    if _is_text_duckdb_type(raw_types[c])
                    else f"regexp_matches(CAST({_quote_ident(c)} AS VARCHAR), ?)"
                    for c in columns
                ]
                where_clauses.append(f"({' OR '.join(parts)})")
                params.extend([f"(?i){raw_search}"] * len(columns))
            elif search_mode == "exact":
                parts = [
                    f"lower(trim({_quote_ident(c)})) = ?"
                    if _is_text_duckdb_type(raw_types[c])
                    else f"lower(trim(CAST({_quote_ident(c)} AS VARCHAR))) = ?"
                    for c in columns
                ]
                where_clauses.append(f"({' OR '.join(parts)})")
                params.extend([needle] * len(columns))
            else:
                has_wild = ("%" in raw_search) or ("_" in raw_search) or ("\\" in raw_search)
                pattern = f"%{_escape_like(raw_search)}%" if has_wild else f"%{raw_search}%"
                esc_sql = " ESCAPE '\\'" if has_wild else ""
                # Use native ILIKE without COALESCE/lower and only cast non-text columns if needed.
                # DuckDB's ILIKE on text columns is vectorized and ~20x faster than lower(CAST(...)) LIKE.
                text_parts = [f"{_quote_ident(c)} ILIKE ?{esc_sql}" for c in columns if _is_text_duckdb_type(raw_types[c])]
                other_parts = [f"CAST({_quote_ident(c)} AS VARCHAR) ILIKE ?{esc_sql}" for c in columns if not _is_text_duckdb_type(raw_types[c])]
                # Skip casting numeric columns when the search term contains no digits/dots/signs.
                use_other = any(ch.isdigit() or ch in ".-+eE" for ch in raw_search)
                parts = text_parts + (other_parts if use_other else [])
                if parts:
                    where_clauses.append(f"({' OR '.join(parts)})")
                    params.extend([pattern] * len(parts))
                else:
                    where_clauses.append("FALSE")

        where_sql = f" WHERE {' AND '.join(where_clauses)}" if where_clauses else ""

        if where_sql:
            filtered_rows = int(cursor.execute(f"SELECT COUNT(*) FROM {from_sql}{where_sql}", params).fetchone()[0])
        else:
            filtered_rows = int(meta["total_rows"])

        total_pages = max(1, math.ceil(filtered_rows / page_size)) if filtered_rows > 0 else 1
        safe_page = min(max(1, page), total_pages)
        offset = (safe_page - 1) * page_size

        if sort_by and sort_by in raw_types:
            direction = "DESC" if sort_dir == "desc" else "ASC"
            order_sql = f' ORDER BY {_quote_ident(sort_by)} {direction} NULLS LAST, "__omnix_row_idx" ASC'
        else:
            order_sql = ' ORDER BY "__omnix_row_idx" ASC'

        select_cols = ", ".join(['"__omnix_row_idx"', *(_quote_ident(c) for c in columns)])
        query_sql = f"SELECT {select_cols} FROM {from_sql}{where_sql}{order_sql} LIMIT ? OFFSET ?"
        page_rows = cursor.execute(query_sql, [*params, int(page_size), int(offset)]).fetchall()

        rows_out = [
            {
                "row_index": int(r[0]),
                "values": {col: _sanitize_scalar(r[1 + i]) for i, col in enumerate(columns)},
            }
            for r in page_rows
        ]

        return {
            "columns": columns,
            "column_types": meta["column_types"],
            "missing_counts": meta["missing_counts"],
            "column_values": meta["column_values"],
            "total_rows": meta["total_rows"],
            "filtered_rows": filtered_rows,
            "total_missing_rows": meta["total_missing_rows"],
            "page": safe_page,
            "page_size": page_size,
            "total_pages": total_pages,
            "rows": rows_out,
            "truncated": meta["truncated"],
        }
    except ValueError:
        raise
    except Exception as exc:
        logger.warning(f"DuckDB grid query failed for {source_path}, falling back to pandas: {exc}")
        return None
    finally:
        if owns_conn and cursor is not None:
            try:
                cursor.close()
            except Exception:
                pass
        elif cursor is not None:
            try:
                cursor.close()
            except Exception:
                pass


def run_dataset_query_duckdb(
    source_path: str,
    *,
    delimiter: str | None = None,
    operation: str = "count",
    column: str | None = None,
    filters: list[dict[str, Any]] | None = None,
    logic: str = "and",
    top_n: int = 10,
) -> dict[str, Any] | None:
    """Execute structured chat ``query_dataset`` calls directly against Parquet via DuckDB.

    Returns ``None`` if DuckDB is unavailable or fails so caller falls back to pandas.
    """
    import time

    if not is_duckdb_available():
        return None

    op_name = (operation or "count").strip().lower()
    if op_name not in {"count", "summary", "value_counts", "missing", "sample", "nunique"}:
        return {"error": f"Unsupported operation '{operation}'."}

    parquet_path = ensure_parquet_sidecar(source_path, delimiter=delimiter)
    if parquet_path is None:
        return None

    started = time.perf_counter()
    with _engine_lock:
        shared_conn = _get_shared_conn()
        conn = shared_conn.cursor()
    try:
        safe_pq = parquet_path.replace("'", "''")
        from_sql = f"read_parquet('{safe_pq}')"
        schema_rows = conn.execute(f"DESCRIBE SELECT * FROM {from_sql}").fetchall()
        columns = [str(r[0]) for r in schema_rows]
        raw_types = {str(r[0]): str(r[1]) for r in schema_rows}
        lower_map = {c.lower(): c for c in columns}

        def _resolve_col(raw: Any) -> str | None:
            if not isinstance(raw, str):
                return None
            target = raw.strip().lstrip("@")
            if not target:
                return None
            if target in raw_types:
                return target
            return lower_map.get(target.lower())

        comb = " OR " if (logic or "and").strip().lower() == "or" else " AND "
        raw_filters = filters if isinstance(filters, list) else []
        if len(raw_filters) > 10:
            return {"error": "Too many filters (max 10)."}

        op_map = {
            "lt": "lt",
            "lte": "lte",
            "gt": "gt",
            "gte": "gte",
            "eq": "eq",
            "neq": "neq",
            "contains": "contains",
            "isnull": "is_missing",
            "notnull": "is_not_missing",
        }
        clauses: list[str] = []
        params: list[Any] = []
        applied_filters: list[str] = []
        for idx, flt in enumerate(raw_filters):
            if not isinstance(flt, dict):
                return {"error": f"Filter #{idx + 1} must be an object."}
            col = _resolve_col(flt.get("column"))
            if not col:
                return {"error": f"Column '{flt.get('column')}' not found in dataset."}
            raw_op = str(flt.get("op") or "").strip().lower()
            if raw_op not in op_map:
                return {"error": f"Unsupported filter operator '{raw_op}'."}
            val = flt.get("value")
            # For eq/neq on text columns match exact string like dataset_query_service,
            # and exclude NULLs on neq so counts reflect rows with non-null differing values.
            mapped_op = "equals" if (raw_op == "eq" and _is_text_duckdb_type(raw_types[col])) else (
                "not_equals" if (raw_op == "neq" and _is_text_duckdb_type(raw_types[col])) else op_map[raw_op]
            )
            try:
                if raw_op == "neq":
                    q_col = _quote_ident(col)
                    if _is_text_duckdb_type(raw_types[col]):
                        needle = "" if val is None else str(val).strip().lower()
                        clause, c_params = (
                            f"({q_col} IS NOT NULL AND trim({q_col}) <> '' AND lower(trim({q_col})) <> ?)",
                            [needle],
                        )
                    else:
                        bound = _parse_numeric_bound(val, "value")
                        clause, c_params = (
                            f"(TRY_CAST({q_col} AS DOUBLE) IS NOT NULL AND TRY_CAST({q_col} AS DOUBLE) <> ?)",
                            [bound],
                        )
                else:
                    clause, c_params = _build_filter_clause(col, raw_types[col], mapped_op, value=val)
            except ValueError as exc:
                return {"error": str(exc)}
            if clause:
                clauses.append(clause)
                params.extend(c_params)
            if raw_op in {"isnull", "notnull"}:
                applied_filters.append(f"{col} {raw_op}")
            else:
                applied_filters.append(f"{col} {raw_op} {val!r}")

        where_sql = f" WHERE ({comb.join(clauses)})" if clauses else ""
        if where_sql:
            cnt_row = conn.execute(
                f"SELECT COUNT(*), COUNT(*) FILTER (WHERE {comb.join(clauses)}) FROM {from_sql}",
                params,
            ).fetchone()
            total_rows = int(cnt_row[0])
            matching_rows = int(cnt_row[1])
        else:
            total_rows = int(conn.execute(f"SELECT COUNT(*) FROM {from_sql}").fetchone()[0])
            matching_rows = total_rows
        match_pct = round((matching_rows / total_rows) * 100, 4) if total_rows > 0 else 0.0

        resolved_col = _resolve_col(column) if column else None
        if column and not resolved_col:
            return {"error": f"Column '{column}' not found in dataset."}

        result: dict[str, Any] = {
            "operation": op_name,
            "total_rows": total_rows,
            "matching_rows": matching_rows,
            "match_pct": match_pct,
            "logic": "or" if comb.strip() == "OR" else "and",
            "filters": applied_filters,
            "column": resolved_col,
        }

        if op_name == "count":
            pass
        elif op_name == "nunique":
            if not resolved_col:
                return {"error": "Operation 'nunique' requires a column."}
            q = _quote_ident(resolved_col)
            row = conn.execute(
                f"SELECT COUNT(DISTINCT {q}), COUNT(*) FILTER (WHERE {q} IS NULL) FROM {from_sql}{where_sql}",
                params,
            ).fetchone()
            result["unique_count"] = int(row[0])
            result["missing_count"] = int(row[1])
        elif op_name == "missing":
            if resolved_col:
                q = _quote_ident(resolved_col)
                miss_expr = (
                    f"({q} IS NULL OR trim({q}) = '')"
                    if _is_text_duckdb_type(raw_types[resolved_col])
                    else f"({q} IS NULL)"
                )
                miss = int(conn.execute(f"SELECT COUNT(*) FILTER (WHERE {miss_expr}) FROM {from_sql}{where_sql}", params).fetchone()[0])
                result["missing_count"] = miss
                result["missing_pct"] = round((miss / matching_rows) * 100, 4) if matching_rows else 0.0
            else:
                exprs = [
                    f"COUNT(*) FILTER (WHERE {_quote_ident(c)} IS NULL OR trim({_quote_ident(c)}) = '')"
                    if _is_text_duckdb_type(raw_types[c])
                    else f"COUNT(*) FILTER (WHERE {_quote_ident(c)} IS NULL)"
                    for c in columns
                ]
                row = conn.execute(f"SELECT {', '.join(exprs)} FROM {from_sql}{where_sql}", params).fetchone()
                pairs = [(c, int(row[i])) for i, c in enumerate(columns) if int(row[i]) > 0]
                pairs.sort(key=lambda x: x[1], reverse=True)
                result["missing_by_column"] = {
                    c: {"count": v, "pct": round((v / matching_rows) * 100, 4) if matching_rows else 0.0}
                    for c, v in pairs[:15]
                }
        elif op_name == "value_counts":
            if not resolved_col:
                return {"error": "Operation 'value_counts' requires a column."}
            limit = max(1, min(int(top_n or 10), 15))
            q = _quote_ident(resolved_col)
            vc_rows = conn.execute(
                f"SELECT {q}, COUNT(*) AS cnt FROM {from_sql}{where_sql} GROUP BY 1 ORDER BY cnt DESC LIMIT ?",
                [*params, limit],
            ).fetchall()
            result["value_counts"] = [
                {
                    "value": "(missing)" if r[0] is None else _sanitize_scalar(r[0]),
                    "count": int(r[1]),
                    "pct": round((int(r[1]) / matching_rows) * 100, 4) if matching_rows else 0.0,
                }
                for r in vc_rows
            ]
        elif op_name == "summary":
            if not resolved_col:
                return {"error": "Operation 'summary' requires a column."}
            q = _quote_ident(resolved_col)
            num = f"TRY_CAST({q} AS DOUBLE)"
            row = conn.execute(
                f"""
                SELECT
                    COUNT({q}),
                    COUNT(*) FILTER (WHERE {q} IS NULL),
                    COUNT(DISTINCT {q}),
                    COUNT({num}),
                    MIN({num}),
                    MAX({num}),
                    AVG({num}),
                    MEDIAN({num}),
                    STDDEV_SAMP({num})
                FROM {from_sql}{where_sql}
                """,
                params,
            ).fetchone()
            base_summary: dict[str, Any] = {
                "dtype": _map_duckdb_type_to_display(raw_types[resolved_col]),
                "non_null": int(row[0]),
                "missing": int(row[1]),
                "unique": int(row[2]),
            }
            if int(row[3]) > 0:
                base_summary.update(
                    {
                        "min": round(float(row[4]), 6) if row[4] is not None else None,
                        "max": round(float(row[5]), 6) if row[5] is not None else None,
                        "mean": round(float(row[6]), 6) if row[6] is not None else None,
                        "median": round(float(row[7]), 6) if row[7] is not None else None,
                        "std": round(float(row[8]), 6) if row[8] is not None else 0.0,
                    }
                )
            result["summary"] = base_summary
        elif op_name == "sample":
            limit = max(1, min(int(top_n or 5), 10))
            cols = [resolved_col] if resolved_col else columns[:12]
            sel = ", ".join(_quote_ident(c) for c in cols)
            s_rows = conn.execute(f"SELECT {sel} FROM {from_sql}{where_sql} LIMIT ?", [*params, limit]).fetchall()
            result["sample_rows"] = [
                {c: _sanitize_scalar(r[i]) for i, c in enumerate(cols)}
                for r in s_rows
            ]

        result["duration_ms"] = int((time.perf_counter() - started) * 1000)
        return result
    except Exception as exc:
        logger.debug(f"DuckDB query_dataset failed for {source_path}, falling back to pandas: {exc}")
        return None
    finally:
        conn.close()
