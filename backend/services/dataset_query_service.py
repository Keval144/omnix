"""Safe, deterministic ad-hoc dataset query runner for chat tool calls.

Executes structured pandas/DuckDB queries and sandboxed read-only ``SELECT`` SQL
directly on the user's uploaded dataset without ever calling ``eval()`` or ``exec()``
on LLM output. All heavy I/O runs off the FastAPI event loop via ``asyncio.to_thread``.
"""

from __future__ import annotations

import asyncio
import logging
import math
import os
import re
import threading
import time
from pathlib import Path
from typing import Any

import pandas as pd

from services.dataset_analyzer import _detect_csv_delimiter, get_fast_readable_path
from services.duckdb_engine import (
    _is_text_duckdb_type,
    _quote_ident,
    _sanitize_scalar,
    ensure_parquet_sidecar,
    is_duckdb_available,
    run_dataset_query_duckdb,
)
from services.experiment_service import _load_dataframe
from utils.storage import download_s3_to_tempfile, is_s3_path, resolve_storage_path

logger = logging.getLogger(__name__)

MAX_FILTERS = 10
MAX_SAMPLE_ROWS = 10
MAX_VALUE_COUNTS = 15
MAX_SQL_PREVIEW_ROWS = 20
MAX_SQL_LENGTH = 2000
SQL_TIMEOUT_SECONDS = 5.0

ALLOWED_OPERATIONS = frozenset(
    {"count", "summary", "value_counts", "missing", "sample", "nunique"}
)
ALLOWED_OPS = frozenset(
    {"lt", "lte", "gt", "gte", "eq", "neq", "contains", "isnull", "notnull"}
)

# Strict read-only SQL deny-list checked AFTER stripping comments and string literals.
_SQL_FORBIDDEN_RE = re.compile(
    r"\b("
    r"insert|update|delete|drop|create|alter|replace|truncate|merge|"
    r"attach|detach|copy|export|import|pragma|set|reset|call|install|load|"
    r"checkpoint|vacuum|force|explain|summarize|describe|show|"
    r"read_csv|read_csv_auto|read_parquet|read_json|read_json_auto|"
    r"read_ndjson|read_ndjson_auto|read_ndjson_objects|read_excel|read_blob|read_text|"
    r"st_read|glob|getenv|current_setting|pg_read_file|http_get|http_post"
    r")\b",
    re.IGNORECASE,
)
_SQL_SINGLE_QUOTED_RE = re.compile(r"'(?:''|[^'])*'")
_SQL_LINE_COMMENT_RE = re.compile(r"--[^\n]*")
_SQL_BLOCK_COMMENT_RE = re.compile(r"/\*.*?\*/", re.DOTALL)


def _resolve_column(df: pd.DataFrame, raw_col: Any) -> str | None:
    if not isinstance(raw_col, str):
        return None
    target = raw_col.strip().lstrip("@")
    if not target:
        return None
    if target in df.columns:
        return target
    lowered = target.lower()
    for col in df.columns:
        if str(col).lower() == lowered:
            return str(col)
    return None


def _build_condition_mask(series: pd.Series, op: str, value: Any) -> pd.Series:
    if op == "isnull":
        return series.isna()
    if op == "notnull":
        return series.notna()
    if op == "contains":
        return series.astype(str).str.contains(str(value or ""), case=False, na=False, regex=False)

    if op in {"lt", "lte", "gt", "gte"}:
        num_series = pd.to_numeric(series, errors="coerce")
        try:
            num_val = float(value)
        except (TypeError, ValueError):
            raise ValueError(f"Operator '{op}' requires a numeric value, got {value!r}") from None
        if op == "lt":
            return num_series < num_val
        if op == "lte":
            return num_series <= num_val
        if op == "gt":
            return num_series > num_val
        return num_series >= num_val

    # eq / neq: compare numerically when both sides parse as numbers, else string compare.
    # For neq, exclude NULL/NaN so results reflect non-null rows that actually differ.
    try:
        num_val = float(value)
        num_series = pd.to_numeric(series, errors="coerce")
        if num_series.notna().any():
            eq_mask = num_series == num_val
            return eq_mask if op == "eq" else (num_series.notna() & ~eq_mask)
    except (TypeError, ValueError):
        pass

    str_series = series.astype(str).str.strip().str.lower()
    str_val = str(value).strip().lower()
    eq_mask = series.notna() & (str_series == str_val)
    return eq_mask if op == "eq" else (series.notna() & ~eq_mask)


def _json_safe(value: Any) -> Any:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None
    if isinstance(value, (bool, int, str)):
        return value
    if isinstance(value, float):
        return round(value, 6)
    if hasattr(value, "item"):
        try:
            return _json_safe(value.item())
        except Exception:
            pass
    return str(value)


def run_dataset_query_on_dataframe(
    df: pd.DataFrame,
    *,
    operation: str = "count",
    column: str | None = None,
    filters: list[dict[str, Any]] | None = None,
    logic: str = "and",
    top_n: int = 10,
) -> dict[str, Any]:
    """Execute a validated structured query on a pandas DataFrame."""
    started = time.perf_counter()
    total_rows = int(len(df))
    op_name = (operation or "count").strip().lower()
    if op_name not in ALLOWED_OPERATIONS:
        return {"error": f"Unsupported operation '{operation}'."}

    comb = (logic or "and").strip().lower()
    if comb not in {"and", "or"}:
        comb = "and"

    applied_filters: list[str] = []
    working = df
    raw_filters = filters if isinstance(filters, list) else []
    if len(raw_filters) > MAX_FILTERS:
        return {"error": f"Too many filters (max {MAX_FILTERS})."}

    if raw_filters:
        masks: list[pd.Series] = []
        for idx, flt in enumerate(raw_filters):
            if not isinstance(flt, dict):
                return {"error": f"Filter #{idx + 1} must be an object."}
            col = _resolve_column(df, flt.get("column"))
            if not col:
                return {"error": f"Column '{flt.get('column')}' not found in dataset."}
            cmp_op = str(flt.get("op") or "").strip().lower()
            if cmp_op not in ALLOWED_OPS:
                return {"error": f"Unsupported filter operator '{cmp_op}'."}
            val = flt.get("value")
            try:
                mask = _build_condition_mask(df[col], cmp_op, val)
            except ValueError as exc:
                return {"error": str(exc)}
            masks.append(mask.fillna(False))
            if cmp_op in {"isnull", "notnull"}:
                applied_filters.append(f"{col} {cmp_op}")
            else:
                applied_filters.append(f"{col} {cmp_op} {val!r}")

        combined = masks[0]
        for m in masks[1:]:
            combined = (combined | m) if comb == "or" else (combined & m)
        working = df[combined]

    matching_rows = int(len(working))
    match_pct = round((matching_rows / total_rows) * 100, 4) if total_rows > 0 else 0.0
    resolved_col = _resolve_column(df, column) if column else None
    if column and not resolved_col:
        return {"error": f"Column '{column}' not found in dataset."}

    result: dict[str, Any] = {
        "operation": op_name,
        "total_rows": total_rows,
        "matching_rows": matching_rows,
        "match_pct": match_pct,
        "logic": comb,
        "filters": applied_filters,
        "column": resolved_col,
    }

    if op_name == "count":
        pass
    elif op_name == "nunique":
        if not resolved_col:
            return {"error": "Operation 'nunique' requires a column."}
        result["unique_count"] = int(working[resolved_col].nunique(dropna=True))
        result["missing_count"] = int(working[resolved_col].isna().sum())
    elif op_name == "missing":
        if resolved_col:
            miss = int(working[resolved_col].isna().sum())
            result["missing_count"] = miss
            result["missing_pct"] = round((miss / matching_rows) * 100, 4) if matching_rows else 0.0
        else:
            miss_series = working.isna().sum()
            miss_series = miss_series[miss_series > 0].sort_values(ascending=False)
            result["missing_by_column"] = {
                str(k): {
                    "count": int(v),
                    "pct": round((int(v) / matching_rows) * 100, 4) if matching_rows else 0.0,
                }
                for k, v in miss_series.head(MAX_VALUE_COUNTS).items()
            }
    elif op_name == "value_counts":
        if not resolved_col:
            return {"error": "Operation 'value_counts' requires a column."}
        limit = max(1, min(int(top_n or 10), MAX_VALUE_COUNTS))
        vc = working[resolved_col].value_counts(dropna=False).head(limit)
        result["value_counts"] = [
            {
                "value": "(missing)" if pd.isna(k) else _json_safe(k),
                "count": int(v),
                "pct": round((int(v) / matching_rows) * 100, 4) if matching_rows else 0.0,
            }
            for k, v in vc.items()
        ]
    elif op_name == "summary":
        if not resolved_col:
            return {"error": "Operation 'summary' requires a column."}
        s = working[resolved_col]
        num = pd.to_numeric(s, errors="coerce")
        if num.notna().any():
            result["summary"] = {
                "dtype": str(s.dtype),
                "non_null": int(s.notna().sum()),
                "missing": int(s.isna().sum()),
                "unique": int(s.nunique(dropna=True)),
                "min": _json_safe(num.min()),
                "max": _json_safe(num.max()),
                "mean": _json_safe(num.mean()),
                "median": _json_safe(num.median()),
                "std": _json_safe(num.std()) if num.notna().sum() > 1 else 0.0,
            }
        else:
            result["summary"] = {
                "dtype": str(s.dtype),
                "non_null": int(s.notna().sum()),
                "missing": int(s.isna().sum()),
                "unique": int(s.nunique(dropna=True)),
            }
    elif op_name == "sample":
        limit = max(1, min(int(top_n or 5), MAX_SAMPLE_ROWS))
        cols = [resolved_col] if resolved_col else list(working.columns[:12])
        result["sample_rows"] = [
            {str(c): _json_safe(rec[c]) for c in cols}
            for rec in working[cols].head(limit).to_dict(orient="records")
        ]

    result["duration_ms"] = int((time.perf_counter() - started) * 1000)
    _attach_code_and_headline(result, raw_filters=raw_filters)
    return result


def _format_pandas_filter(flt: dict[str, Any]) -> str:
    col = str(flt.get("column") or "").strip().lstrip("@")
    op = str(flt.get("op") or "").strip().lower()
    val = flt.get("value")
    col_ref = f"df[{col!r}]"
    if op == "isnull":
        return f"{col_ref}.isna()"
    if op == "notnull":
        return f"{col_ref}.notna()"
    if op == "contains":
        return f"{col_ref}.astype(str).str.contains({str(val or '')!r}, case=False, na=False, regex=False)"
    op_sym = {"lt": "<", "lte": "<=", "gt": ">", "gte": ">=", "eq": "==", "neq": "!="}.get(op, op)
    try:
        num_val = float(val)
        if op in {"lt", "lte", "gt", "gte"}:
            return f"(pd.to_numeric({col_ref}, errors='coerce') {op_sym} {num_val:g})"
        return f"({col_ref} {op_sym} {num_val:g})"
    except (TypeError, ValueError):
        return f"({col_ref}.astype(str).str.strip().str.lower() {op_sym} {str(val).strip().lower()!r})"


def _format_sql_filter(flt: dict[str, Any]) -> str:
    col = str(flt.get("column") or "").strip().lstrip("@")
    q = _quote_ident(col)
    op = str(flt.get("op") or "").strip().lower()
    val = flt.get("value")
    if op == "isnull":
        return f"{q} IS NULL"
    if op == "notnull":
        return f"{q} IS NOT NULL"
    if op == "contains":
        safe = str(val or "").replace("'", "''")
        return f"lower(CAST({q} AS VARCHAR)) LIKE '%{safe.lower()}%'"
    op_sym = {"lt": "<", "lte": "<=", "gt": ">", "gte": ">=", "eq": "=", "neq": "<>"}.get(op, op)
    try:
        num_val = float(val)
        if op in {"lt", "lte", "gt", "gte"}:
            return f"TRY_CAST({q} AS DOUBLE) {op_sym} {num_val:g}"
        return f"TRY_CAST({q} AS DOUBLE) {op_sym} {num_val:g}"
    except (TypeError, ValueError):
        safe = str(val).strip().replace("'", "''").lower()
        return f"lower(trim(CAST({q} AS VARCHAR))) {op_sym} '{safe}'"


def _attach_code_and_headline(
    result: dict[str, Any],
    *,
    raw_filters: list[dict[str, Any]] | None = None,
) -> None:
    """Attach reproducible SQL + pandas code and a crisp straight-answer headline."""
    if result.get("error"):
        return
    op_name = str(result.get("operation") or "count").lower()
    col = result.get("column")
    comb = str(result.get("logic") or "and").lower()
    valid_filters = [f for f in (raw_filters or []) if isinstance(f, dict) and f.get("column") and f.get("op")]

    if valid_filters:
        py_join = " | " if comb == "or" else " & "
        sql_join = " OR " if comb == "or" else " AND "
        mask_expr = py_join.join(_format_pandas_filter(f) for f in valid_filters)
        where_expr = " WHERE " + sql_join.join(_format_sql_filter(f) for f in valid_filters)
        df_expr = f"df[{mask_expr}]"
    else:
        where_expr = ""
        df_expr = "df"

    if not result.get("pandas_code"):
        if op_name == "count":
            result["pandas_code"] = f"len({df_expr})"
        elif op_name == "nunique" and col:
            result["pandas_code"] = f"{df_expr}[{col!r}].nunique(dropna=True)"
        elif op_name == "missing":
            result["pandas_code"] = (
                f"{df_expr}[{col!r}].isna().sum()" if col else f"{df_expr}.isna().sum().loc[lambda s: s > 0]"
            )
        elif op_name == "value_counts" and col:
            result["pandas_code"] = f"{df_expr}[{col!r}].value_counts(dropna=False).head({MAX_VALUE_COUNTS})"
        elif op_name == "summary" and col:
            result["pandas_code"] = f"{df_expr}[{col!r}].describe()"
        elif op_name == "sample":
            result["pandas_code"] = f"{df_expr}.head({MAX_SAMPLE_ROWS})"

    if not result.get("sql"):
        if op_name == "count":
            result["sql"] = f"SELECT COUNT(*) AS matching_rows FROM data{where_expr}"
        elif op_name == "nunique" and col:
            result["sql"] = f"SELECT COUNT(DISTINCT {_quote_ident(col)}) AS unique_count FROM data{where_expr}"
        elif op_name == "missing" and col:
            result["sql"] = f"SELECT COUNT(*) FILTER (WHERE {_quote_ident(col)} IS NULL) AS missing_count FROM data{where_expr}"
        elif op_name == "value_counts" and col:
            q = _quote_ident(col)
            result["sql"] = f"SELECT {q}, COUNT(*) AS cnt FROM data{where_expr} GROUP BY 1 ORDER BY cnt DESC LIMIT {MAX_VALUE_COUNTS}"
        elif op_name == "summary" and col:
            q = _quote_ident(col)
            result["sql"] = f"SELECT MIN({q}), MEDIAN({q}), AVG({q}), MAX({q}) FROM data{where_expr}"
        elif op_name == "sample":
            result["sql"] = f"SELECT * FROM data{where_expr} LIMIT {MAX_SAMPLE_ROWS}"

    if not result.get("answer_headline"):
        total = result.get("total_rows")
        matched = result.get("matching_rows")
        pct = result.get("match_pct")
        if op_name == "count" and matched is not None:
            if total:
                result["answer_headline"] = f"{matched:,} of {total:,} rows ({pct}%)"
            else:
                result["answer_headline"] = f"{matched:,} rows"
        elif op_name == "nunique" and "unique_count" in result:
            result["answer_headline"] = f"{result['unique_count']:,} unique values"
        elif op_name == "missing":
            if "missing_count" in result:
                result["answer_headline"] = f"{result['missing_count']:,} missing ({result.get('missing_pct', 0)}%)"
            elif isinstance(result.get("missing_by_column"), dict):
                n_cols = len(result["missing_by_column"])
                result["answer_headline"] = (
                    "0 missing values across all columns" if n_cols == 0 else f"{n_cols} column(s) have missing values"
                )
        elif op_name == "value_counts" and result.get("value_counts"):
            top = result["value_counts"][0]
            result["answer_headline"] = f"Top: {top['value']} ({top['count']:,} rows, {top['pct']}%)"
        elif op_name == "summary" and isinstance(result.get("summary"), dict):
            s = result["summary"]
            if "min" in s and "max" in s:
                result["answer_headline"] = f"min={s['min']}, median={s.get('median')}, max={s['max']}"
            else:
                result["answer_headline"] = f"{s.get('unique', 0):,} unique, {s.get('missing', 0):,} missing"
        elif op_name == "sample" and matched is not None:
            result["answer_headline"] = f"Showing {len(result.get('sample_rows') or [])} of {matched:,} matching rows"


def validate_readonly_sql(sql: str) -> str | None:
    """Return error message if SQL is unsafe, or None if it is a safe read-only SELECT/WITH query."""
    if not sql or not isinstance(sql, str):
        return "SQL query must be a non-empty string."
    trimmed = sql.strip()
    if len(trimmed) > MAX_SQL_LENGTH:
        return f"SQL query exceeds max length ({MAX_SQL_LENGTH} chars)."
    # Strip trailing single semicolon only; reject multi-statement queries.
    if trimmed.endswith(";"):
        trimmed = trimmed[:-1].strip()
    # Reject SQL comments to prevent keyword smuggling.
    if "--" in trimmed or "/*" in trimmed or "*/" in trimmed:
        return "SQL comments are not allowed in read-only queries."
    # Strip string literals before checking keywords/semicolons so values like 'drop;off' pass.
    scrubbed = _SQL_SINGLE_QUOTED_RE.sub("''", trimmed)
    if ";" in scrubbed:
        return "Only a single SELECT statement is allowed."
    first_word = scrubbed.split(None, 1)[0].upper() if scrubbed.split() else ""
    if first_word not in {"SELECT", "WITH"}:
        return "Only read-only SELECT / WITH queries are allowed."
    forbidden = _SQL_FORBIDDEN_RE.search(scrubbed)
    if forbidden:
        return f"Disallowed SQL keyword/function: '{forbidden.group(1)}'."
    return None


def _run_sql_from_path(
    file_path: str,
    file_type: str | None,
    sql: str,
    *,
    label: str | None = None,
    pandas_code: str | None = None,
    allowed_user_id: str | None = None,
) -> dict[str, Any]:
    err = validate_readonly_sql(sql)
    if err:
        return {"operation": "sql", "sql": sql, "error": err}
    if not is_duckdb_available():
        return {"operation": "sql", "sql": sql, "error": "DuckDB SQL engine is unavailable."}

    import duckdb

    cleaned_sql = sql.strip().rstrip(";").strip()
    started = time.perf_counter()

    def _exec_on_local(local_path: str, effective_type: str | None) -> dict[str, Any]:
        fast_path = get_fast_readable_path(local_path)
        ext = Path(fast_path).suffix.lower() or f".{(effective_type or 'csv').lstrip('.').lower()}"
        conn = duckdb.connect(":memory:")
        timer: threading.Timer | None = None
        try:
            conn.execute("SET memory_limit='128MB'")
            conn.execute("SET threads=2")
            if ext == ".csv":
                delimiter = _detect_csv_delimiter(fast_path)
                pq_path = ensure_parquet_sidecar(fast_path, delimiter=delimiter, max_rows=None)
                if pq_path is not None:
                    safe_pq = pq_path.replace("'", "''")
                    conn.execute(f"CREATE TABLE data AS SELECT * FROM read_parquet('{safe_pq}')")
                else:
                    safe_csv = fast_path.replace("'", "''")
                    delim_opt = f", delim='{delimiter}'" if delimiter in {",", ";", "\t", "|"} else ""
                    conn.execute(
                        f"CREATE TABLE data AS SELECT * FROM read_csv_auto('{safe_csv}', sample_size=5000, ignore_errors=false{delim_opt})"
                    )
            elif ext == ".parquet":
                safe_pq = fast_path.replace("'", "''")
                conn.execute(f"CREATE TABLE data AS SELECT * FROM read_parquet('{safe_pq}')")
            else:
                df = _load_dataframe(fast_path, file_type=effective_type)
                conn.register("_omnix_src_df", df)
                conn.execute("CREATE TABLE data AS SELECT * FROM _omnix_src_df")
                conn.unregister("_omnix_src_df")

            # Lock down filesystem & network access strictly BEFORE running LLM-generated SQL.
            conn.execute("SET enable_external_access=false")
            total_rows = int(conn.execute("SELECT COUNT(*) FROM data").fetchone()[0])

            timer = threading.Timer(SQL_TIMEOUT_SECONDS, conn.interrupt)
            timer.daemon = True
            timer.start()

            wrapped_sql = f"SELECT * FROM ({cleaned_sql}) AS _omnix_q LIMIT {MAX_SQL_PREVIEW_ROWS + 1}"
            cursor = conn.execute(wrapped_sql)
            cols = [str(desc[0]) for desc in (cursor.description or [])]
            fetched = cursor.fetchmany(MAX_SQL_PREVIEW_ROWS + 1)
            truncated = len(fetched) > MAX_SQL_PREVIEW_ROWS
            rows_slice = fetched[:MAX_SQL_PREVIEW_ROWS]
            rows_dicts = [
                {cols[i]: _sanitize_scalar(row[i]) for i in range(len(cols))}
                for row in rows_slice
            ]
            duration_ms = int((time.perf_counter() - started) * 1000)

            headline = ""
            matching_rows: int | None = None
            match_pct: float | None = None
            if len(rows_dicts) == 1 and len(cols) == 1:
                val = rows_dicts[0][cols[0]]
                if isinstance(val, (int, float)) and not isinstance(val, bool):
                    if cols[0].lower().endswith(("count", "cnt", "rows", "illegal", "invalid", "duplicates")) or isinstance(val, int):
                        matching_rows = int(val)
                        match_pct = round((matching_rows / total_rows) * 100, 4) if total_rows > 0 else 0.0
                        headline = f"{matching_rows:,} of {total_rows:,} rows ({match_pct}%)"
                    else:
                        headline = f"{val:,.4f}".rstrip("0").rstrip(".")
                else:
                    headline = str(val)
            elif len(rows_dicts) == 1 and len(cols) >= 2:
                parts = []
                for c in cols[:4]:
                    v = rows_dicts[0][c]
                    parts.append(f"{c}={v:,}" if isinstance(v, int) and not isinstance(v, bool) else f"{c}={v}")
                headline = " | ".join(parts)
            elif len(rows_dicts) > 1:
                headline = f"{len(rows_dicts)}{'+' if truncated else ''} result row(s)"
            else:
                headline = "0 rows returned"

            return {
                "operation": "sql",
                "label": label or "SQL Query",
                "sql": cleaned_sql,
                "pandas_code": pandas_code or f"# Equivalent DuckDB SQL executed in {duration_ms} ms",
                "total_rows": total_rows,
                "matching_rows": matching_rows,
                "match_pct": match_pct,
                "columns": cols,
                "sample_rows": rows_dicts,
                "row_count": len(rows_dicts),
                "truncated": truncated,
                "answer_headline": headline,
                "duration_ms": duration_ms,
            }
        except Exception as exc:
            return {
                "operation": "sql",
                "label": label or "SQL Query",
                "sql": cleaned_sql,
                "error": str(exc)[:400],
                "duration_ms": int((time.perf_counter() - started) * 1000),
            }
        finally:
            if timer is not None:
                timer.cancel()
            conn.close()

    if is_s3_path(file_path):
        suffix = f".{(file_type or 'csv').lstrip('.')}"
        with download_s3_to_tempfile(file_path, suffix=suffix) as tmp_path:
            return _exec_on_local(tmp_path, file_type)
    resolved = resolve_storage_path(file_path, allowed_user_id=allowed_user_id)
    return _exec_on_local(resolved, file_type)


async def run_sql_query_async(
    *,
    file_path: str,
    file_type: str | None,
    sql: str,
    label: str | None = None,
    pandas_code: str | None = None,
    allowed_user_id: str | None = None,
) -> dict[str, Any]:
    """Run a validated read-only DuckDB SQL query off the async event loop."""
    return await asyncio.to_thread(
        _run_sql_from_path,
        file_path,
        file_type,
        sql,
        label=label,
        pandas_code=pandas_code,
        allowed_user_id=allowed_user_id,
    )


def build_schema_card(summary: dict[str, Any] | None) -> str:
    """Build a compact schema + range + unit-hint card for the LLM tool router & chat prompt."""
    if not isinstance(summary, dict):
        return ""
    cols = summary.get("column_names") or []
    if not cols:
        return ""
    col_types = summary.get("column_types") if isinstance(summary.get("column_types"), dict) else {}
    missing = summary.get("missing_values") if isinstance(summary.get("missing_values"), dict) else {}
    num_stats = summary.get("numeric_summary") if isinstance(summary.get("numeric_summary"), dict) else {}
    total_rows = int(summary.get("rows") or 0)

    lines: list[str] = [f"Schema ({total_rows:,} rows, {len(cols)} cols, SQL table name: `data`):"]
    for raw_col in cols[:40]:
        col = str(raw_col)
        dtype = str(col_types.get(col) or "unknown")
        miss = int(missing.get(col) or 0)
        parts = [f"- {col} ({dtype})"]
        if miss > 0 and total_rows > 0:
            parts.append(f"nulls={miss:,} ({round(miss / total_rows * 100, 1)}%)")
        stat = num_stats.get(col)
        if isinstance(stat, dict):
            mn = stat.get("min")
            mx = stat.get("max")
            med = stat.get("median") if stat.get("median") is not None else stat.get("50%")
            if mn is not None and mx is not None:
                parts.append(f"range=[{mn} .. {mx}]")
            if col.lower() in {"age", "patient_age", "user_age"} or "age" in col.lower():
                try:
                    num_max = float(mx) if mx is not None else 0.0
                    num_med = float(med) if med is not None else num_max
                    if num_max > 250 or num_med > 1000:
                        parts.append("UNIT HINT: likely DAYS (18y=6570, 30y=10957, 120y=43830)")
                    else:
                        parts.append("UNIT HINT: likely YEARS (valid human range 0..120)")
                except (TypeError, ValueError):
                    pass
        lines.append(" ".join(parts))
    if len(cols) > 40:
        lines.append(f"... (+{len(cols) - 40} more columns)")
    return "\n".join(lines)


def _find_col(summary: dict[str, Any] | None, keywords: tuple[str, ...]) -> str | None:
    if not isinstance(summary, dict):
        return None
    cols = [str(c) for c in (summary.get("column_names") or [])]
    for kw in keywords:
        exact = next((c for c in cols if c.lower() == kw), None)
        if exact:
            return exact
    for kw in keywords:
        partial = next((c for c in cols if kw in c.lower()), None)
        if partial:
            return partial
    return None


def detect_fallback_dataset_queries(
    prompt: str,
    summary: dict[str, Any] | None,
) -> list[dict[str, Any]]:
    """Deterministic fallback query detector when the LLM tool router misses or times out.

    Covers high-frequency factual checks like:
    - 'how many ages are illegal / invalid / impossible / negative / > 120'
    - 'how many missing / null values'
    - 'how many duplicate rows'
    - 'how many negative values in <col>'
    """
    if not prompt or not isinstance(summary, dict):
        return []
    cols = [str(c) for c in (summary.get("column_names") or [])]
    if not cols:
        return []
    lowered = prompt.lower()
    num_stats = summary.get("numeric_summary") if isinstance(summary.get("numeric_summary"), dict) else {}
    queries: list[dict[str, Any]] = []

    # 1. Illegal / invalid / impossible ages (handles both years and days automatically!).
    if re.search(r"\bage\b|\bages\b", lowered) and re.search(
        r"\b(illegal|invalid|impossible|corrupt|bad|wrong|unrealistic|negative|over\s*120|above\s*120|under\s*0|<\s*0|>\s*120|outlier|weird|range)\b",
        lowered,
    ):
        age_col = _find_col(summary, ("age", "patient_age", "user_age", "age_years", "age_days"))
        if age_col:
            q = _quote_ident(age_col)
            stat = num_stats.get(age_col) if isinstance(num_stats.get(age_col), dict) else {}
            mx = float(stat["max"]) if isinstance(stat.get("max"), (int, float)) else 0.0
            med = float(stat["median"]) if isinstance(stat.get("median"), (int, float)) else (
                float(stat["50%"]) if isinstance(stat.get("50%"), (int, float)) else mx
            )
            in_days = mx > 250 or med > 1000
            if in_days:
                low_b, high_b, unit = 0, 43830, "days (0..120 yrs)"
            else:
                low_b, high_b, unit = 0, 120, "years"
            queries.append(
                {
                    "tool": "run_sql_query",
                    "label": f"Invalid {age_col} check ({unit})",
                    "sql": (
                        f"SELECT COUNT(*) AS invalid_count, "
                        f"COUNT(*) FILTER (WHERE TRY_CAST({q} AS DOUBLE) < {low_b}) AS below_{low_b}, "
                        f"COUNT(*) FILTER (WHERE TRY_CAST({q} AS DOUBLE) > {high_b}) AS above_{high_b}, "
                        f"MIN(TRY_CAST({q} AS DOUBLE)) AS min_val, MAX(TRY_CAST({q} AS DOUBLE)) AS max_val "
                        f"FROM data WHERE TRY_CAST({q} AS DOUBLE) < {low_b} OR TRY_CAST({q} AS DOUBLE) > {high_b}"
                    ),
                    "pandas_code": (
                        f"s = pd.to_numeric(df[{age_col!r}], errors='coerce')\n"
                        f"df[(s < {low_b}) | (s > {high_b})]"
                    ),
                }
            )
            queries.append(
                {
                    "tool": "run_sql_query",
                    "label": f"Sample invalid {age_col} rows",
                    "sql": (
                        f"SELECT * FROM data "
                        f"WHERE TRY_CAST({q} AS DOUBLE) < {low_b} OR TRY_CAST({q} AS DOUBLE) > {high_b} "
                        f"LIMIT 10"
                    ),
                    "pandas_code": f"s = pd.to_numeric(df[{age_col!r}], errors='coerce'); df[(s < {low_b}) | (s > {high_b})].head(10)",
                }
            )

    # 2. Exact duplicate rows check
    if re.search(r"\bduplicate(s|d)?\b", lowered) and re.search(r"\b(how many|count|number|any|check|find|show)\b", lowered):
        col_list = ", ".join(_quote_ident(c) for c in cols)
        queries.append(
            {
                "tool": "run_sql_query",
                "label": "Exact duplicate rows",
                "sql": (
                    f"SELECT (SELECT COUNT(*) FROM data) - (SELECT COUNT(*) FROM (SELECT DISTINCT {col_list} FROM data)) AS duplicate_rows"
                ),
                "pandas_code": "int(df.duplicated().sum())",
            }
        )

    # 3. Missing / null counts check
    if re.search(r"\b(missing|null|nan|empty)\b", lowered) and re.search(r"\b(how many|count|number|which|check|show)\b", lowered):
        mentioned_col = next((c for c in cols if re.search(rf"\b{re.escape(c.lower())}\b", lowered)), None)
        queries.append(
            {
                "tool": "query_dataset",
                "operation": "missing",
                "column": mentioned_col,
            }
        )

    # 4. Negative values in a mentioned numeric column
    if re.search(r"\bnegative\b", lowered) and not queries:
        mentioned_col = next((c for c in cols if re.search(rf"\b{re.escape(c.lower())}\b", lowered)), None)
        if mentioned_col:
            queries.append(
                {
                    "tool": "query_dataset",
                    "operation": "count",
                    "filters": [{"column": mentioned_col, "op": "lt", "value": 0}],
                    "logic": "and",
                }
            )

    return queries[:3]


def compact_query_payload_for_storage(payload: dict[str, Any]) -> dict[str, Any]:
    """Strip bloated fields so persisted ChatMessage.metadata_json stays compact (<8 KB)."""
    if not isinstance(payload, dict):
        return {}
    out: dict[str, Any] = {}
    for k in (
        "operation",
        "label",
        "answer_headline",
        "sql",
        "pandas_code",
        "total_rows",
        "matching_rows",
        "match_pct",
        "logic",
        "filters",
        "column",
        "columns",
        "unique_count",
        "missing_count",
        "missing_pct",
        "missing_by_column",
        "value_counts",
        "summary",
        "row_count",
        "truncated",
        "duration_ms",
        "error",
    ):
        if k in payload and payload[k] is not None:
            out[k] = payload[k]
    if isinstance(payload.get("sample_rows"), list):
        out["sample_rows"] = payload["sample_rows"][:10]
    return out


def _run_query_from_path(
    file_path: str,
    file_type: str | None,
    operation: str,
    column: str | None,
    filters: list[dict[str, Any]] | None,
    logic: str,
    top_n: int,
    allowed_user_id: str | None = None,
) -> dict[str, Any]:
    if is_s3_path(file_path):
        suffix = f".{(file_type or 'csv').lstrip('.')}"
        with download_s3_to_tempfile(file_path, suffix=suffix) as tmp_path:
            df = _load_dataframe(tmp_path, file_type=file_type)
    else:
        resolved = resolve_storage_path(file_path, allowed_user_id=allowed_user_id)
        fast_path = get_fast_readable_path(resolved)
        if fast_path.lower().endswith(".csv"):
            delimiter = _detect_csv_delimiter(fast_path)
            duck_res = run_dataset_query_duckdb(
                fast_path,
                delimiter=delimiter,
                operation=operation,
                column=column,
                filters=filters,
                logic=logic,
                top_n=top_n,
            )
            if duck_res is not None:
                _attach_code_and_headline(duck_res, raw_filters=filters)
                return duck_res
        df = _load_dataframe(fast_path, file_type="csv" if fast_path.endswith(".csv") else file_type)
    return run_dataset_query_on_dataframe(
        df,
        operation=operation,
        column=column,
        filters=filters,
        logic=logic,
        top_n=top_n,
    )


async def run_dataset_query_async(
    *,
    file_path: str,
    file_type: str | None,
    operation: str = "count",
    column: str | None = None,
    filters: list[dict[str, Any]] | None = None,
    logic: str = "and",
    top_n: int = 10,
    allowed_user_id: str | None = None,
) -> dict[str, Any]:
    """Run a structured dataset query off the async event loop."""
    return await asyncio.to_thread(
        _run_query_from_path,
        file_path,
        file_type,
        operation,
        column,
        filters,
        logic,
        top_n,
        allowed_user_id,
    )


def format_dataset_query_for_prompt(payload: dict[str, Any]) -> str:
    """Format executed query output so the LLM reports exact verified numbers."""
    if not payload:
        return ""
    if payload.get("error"):
        return f"=== DATASET QUERY ERROR ===\n{payload['error']}"

    lines = [
        "=== VERIFIED EXECUTED DATASET QUERY RESULT (RUN ON THE USER'S ACTUAL DATASET) ===",
        f"Answer Headline: {payload.get('answer_headline') or 'See rows below'}",
        f"Operation: {payload.get('operation')} | Total rows: {payload.get('total_rows')} | "
        f"Matching rows: {payload.get('matching_rows')} ({payload.get('match_pct')}%) | "
        f"Runtime: {payload.get('duration_ms', 0)} ms",
    ]
    if payload.get("label"):
        lines.append(f"Check: {payload['label']}")
    if payload.get("sql"):
        lines.append(f"Executed SQL: {payload['sql']}")
    if payload.get("pandas_code"):
        lines.append(f"Equivalent Python: {payload['pandas_code']}")
    if payload.get("filters"):
        joiner = f" {str(payload.get('logic', 'and')).upper()} "
        lines.append(f"Filter: {joiner.join(payload['filters'])}")
    if payload.get("column"):
        lines.append(f"Column: {payload['column']}")

    if "unique_count" in payload:
        lines.append(
            f"Unique values: {payload['unique_count']} | Missing: {payload.get('missing_count', 0)}"
        )
    if "missing_count" in payload and payload.get("operation") == "missing":
        lines.append(f"Missing count: {payload['missing_count']} ({payload.get('missing_pct', 0)}%)")
    if "missing_by_column" in payload:
        if payload["missing_by_column"]:
            for col, info in payload["missing_by_column"].items():
                lines.append(f"- {col}: {info['count']} missing ({info['pct']}%)")
        else:
            lines.append("No missing values found.")
    if "value_counts" in payload:
        for entry in payload["value_counts"]:
            lines.append(f"- {entry['value']}: {entry['count']} ({entry['pct']}%)")
    if "summary" in payload:
        lines.append("Summary: " + ", ".join(f"{k}={v}" for k, v in payload["summary"].items()))
    if "sample_rows" in payload:
        lines.append(f"Sample rows ({len(payload['sample_rows'])}): {payload['sample_rows']}")

    return "\n".join(lines)
