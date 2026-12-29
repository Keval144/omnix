from collections import OrderedDict
import asyncio
from concurrent.futures import ThreadPoolExecutor
import csv
import math
import os
from pathlib import Path
import re
import tempfile
import threading

import openpyxl
import pandas as pd

from config import get_settings
from services.duckdb_engine import (
    ensure_parquet_sidecar,
    invalidate_parquet_sidecar,
    read_dataset_rows_duckdb,
)
from utils.storage import download_s3_to_tempfile, is_s3_path

_configured_workers = get_settings().dataset_executor_workers
_default_workers = max(2, min(8, os.cpu_count() or 2))
_executor = ThreadPoolExecutor(max_workers=_configured_workers if _configured_workers > 0 else _default_workers)
MAX_SAMPLE_ROWS = 5000
MAX_ANALYSIS_ROWS = 50000
MAX_EDITABLE_ROWS = 50000
ROW_COUNT_CHUNK_SIZE = 1024 * 1024  # 1 MiB
DELIMITER_SAMPLE_BYTES = 64 * 1024  # 64 KiB
CSV_CANDIDATE_DELIMITERS = (",", ";", "\t", "|")
EXCEL_SIDECAR_SUFFIX = ".omnix_cache.csv"

_EXCEL_BUILD_LOCKS: dict[str, threading.Lock] = {}
_EXCEL_BUILD_LOCKS_GUARD = threading.Lock()
_PANDAS_META_CACHE: OrderedDict[tuple[str, int, int], dict] = OrderedDict()
_PANDAS_META_CACHE_MAX = 32
_PANDAS_META_LOCK = threading.Lock()
_CSV_INFO_CACHE: OrderedDict[tuple[str, int, int], tuple[str, int]] = OrderedDict()
_CSV_INFO_CACHE_MAX = 128


def _get_cached_csv_info(path: str) -> tuple[str, int]:
    """Cache (delimiter, total_rows) by (path, mtime_ns, size) to skip byte scans on warm reads."""
    try:
        st = os.stat(path)
        key = (os.path.abspath(path), st.st_mtime_ns, st.st_size)
        with _PANDAS_META_LOCK:
            cached = _CSV_INFO_CACHE.get(key)
            if cached is not None:
                _CSV_INFO_CACHE.move_to_end(key)
                return cached
        info = (_detect_csv_delimiter(path), _count_csv_rows(path))
        with _PANDAS_META_LOCK:
            if key in _CSV_INFO_CACHE:
                _CSV_INFO_CACHE.move_to_end(key)
            elif len(_CSV_INFO_CACHE) >= _CSV_INFO_CACHE_MAX:
                _CSV_INFO_CACHE.popitem(last=False)
            _CSV_INFO_CACHE[key] = info
        return info
    except OSError:
        return _detect_csv_delimiter(path), _count_csv_rows(path)


def _excel_sidecar_path(path: str) -> str:
    return f"{path}{EXCEL_SIDECAR_SUFFIX}"


def _get_excel_lock(path: str) -> threading.Lock:
    key = os.path.abspath(path)
    with _EXCEL_BUILD_LOCKS_GUARD:
        if len(_EXCEL_BUILD_LOCKS) > 128:
            for k in list(_EXCEL_BUILD_LOCKS.keys()):
                if not _EXCEL_BUILD_LOCKS[k].locked():
                    _EXCEL_BUILD_LOCKS.pop(k, None)
        lock = _EXCEL_BUILD_LOCKS.get(key)
        if lock is None:
            lock = threading.Lock()
            _EXCEL_BUILD_LOCKS[key] = lock
        return lock


def _evict_pandas_meta_cache(path: str) -> None:
    resolved = os.path.abspath(path)
    with _PANDAS_META_LOCK:
        for k in [k for k in _PANDAS_META_CACHE if k[0] == resolved]:
            _PANDAS_META_CACHE.pop(k, None)
        for k in [k for k in _CSV_INFO_CACHE if k[0] == resolved]:
            _CSV_INFO_CACHE.pop(k, None)


def invalidate_excel_sidecar(path: str) -> None:
    sidecar = _excel_sidecar_path(path)
    if os.path.exists(sidecar):
        invalidate_parquet_sidecar(sidecar)
        _evict_pandas_meta_cache(sidecar)
        try:
            os.remove(sidecar)
        except OSError:
            pass
    invalidate_parquet_sidecar(path)
    _evict_pandas_meta_cache(path)


def get_fast_readable_path(path: str) -> str:
    """For local Excel files, maintain a fast CSV sidecar so repeated reads skip openpyxl."""
    suffix = Path(path).suffix.lower()
    if suffix not in {".xlsx", ".xls"}:
        return path
    sidecar = _excel_sidecar_path(path)
    try:
        src_mtime = os.path.getmtime(path)
        if os.path.exists(sidecar) and os.path.getmtime(sidecar) >= src_mtime:
            return sidecar
        with _get_excel_lock(path):
            if os.path.exists(sidecar) and os.path.getmtime(sidecar) >= src_mtime:
                return sidecar
            df = pd.read_excel(path, nrows=MAX_ANALYSIS_ROWS)
            fd, temp_csv = tempfile.mkstemp(dir=str(Path(path).parent), suffix=".tmp.csv")
            os.close(fd)
            try:
                df.to_csv(temp_csv, index=False)
                os.replace(temp_csv, sidecar)
                return sidecar
            except Exception:
                if os.path.exists(temp_csv):
                    os.remove(temp_csv)
                return path
    except Exception:
        return path


def _detect_csv_delimiter(path: str) -> str:
    """Detect the field delimiter for a CSV file (supports ',', ';', '\\t', '|')."""
    try:
        with open(path, "r", encoding="utf-8-sig", errors="replace", newline="") as file_obj:
            sample = file_obj.read(DELIMITER_SAMPLE_BYTES)
    except OSError:
        return ","

    lines = [line for line in sample.splitlines() if line.strip()][:15]
    if not lines:
        return ","

    # First try csv.Sniffer on the sample and verify it splits the header cleanly.
    try:
        dialect = csv.Sniffer().sniff("\n".join(lines), delimiters="".join(CSV_CANDIDATE_DELIMITERS))
        sniffed = dialect.delimiter
        if sniffed in CSV_CANDIDATE_DELIMITERS:
            header_cols = len(next(csv.reader([lines[0]], delimiter=sniffed)))
            if header_cols > 1:
                return sniffed
    except csv.Error:
        pass

    # Fallback: score each candidate delimiter by consistent column counts across sample lines.
    best_delimiter = ","
    best_score: tuple[int, int, int] = (0, 0, 0)
    for idx, delim in enumerate(CSV_CANDIDATE_DELIMITERS):
        counts = [len(next(csv.reader([line], delimiter=delim))) for line in lines]
        header_cols = counts[0]
        if header_cols < 2:
            continue
        consistent_lines = sum(1 for c in counts if c == header_cols)
        # Prefer consistency across rows, then wider split, then canonical delimiter order.
        score = (consistent_lines, header_cols, -idx)
        if score > best_score:
            best_score = score
            best_delimiter = delim

    return best_delimiter


def _count_csv_rows(path: str) -> int:
    """Count CSV data rows in constant O(1 MiB) memory."""
    newline_count = 0
    saw_bytes = False
    last_byte = b""

    with open(path, "rb") as file_obj:
        while chunk := file_obj.read(ROW_COUNT_CHUNK_SIZE):
            saw_bytes = True
            newline_count += chunk.count(b"\n")
            last_byte = chunk[-1:]

    if not saw_bytes:
        return 0

    total_lines = newline_count + (0 if last_byte == b"\n" else 1)
    return max(0, total_lines - 1)


def _compute_csv_missing_values(path: str, columns: list[str], sep: str = ",") -> dict[str, int]:
    """Accumulate missing value counts in bounded chunks without holding the full CSV in RAM."""
    missing_counts = {str(col): 0 for col in columns}
    rows_scanned = 0

    for chunk in pd.read_csv(path, sep=sep, chunksize=MAX_SAMPLE_ROWS, low_memory=True):
        chunk_nulls = chunk.isnull().sum().to_dict()
        for col, count in chunk_nulls.items():
            key = str(col)
            if key in missing_counts:
                missing_counts[key] += int(count)
        rows_scanned += len(chunk)
        del chunk
        if rows_scanned >= MAX_ANALYSIS_ROWS:
            break

    return missing_counts


def _analyze_xlsx_streaming(path: str) -> tuple[pd.DataFrame, int, dict[str, int]]:
    """Stream .xlsx rows with openpyxl read_only=True so large workbooks don't load into RAM."""
    workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        sheet = workbook.active
        row_iter = sheet.iter_rows(values_only=True)

        header_row = next(row_iter, None)
        if header_row is None:
            return pd.DataFrame(), 0, {}

        columns = [
            str(cell) if cell is not None and str(cell).strip() else f"column_{idx}"
            for idx, cell in enumerate(header_row)
        ]
        num_cols = len(columns)
        sample_rows: list[tuple] = []
        missing_counts = {col: 0 for col in columns}
        total_rows = 0

        for row in row_iter:
            total_rows += 1
            if total_rows <= MAX_SAMPLE_ROWS:
                normalized = tuple(row[i] if i < len(row) else None for i in range(num_cols))
                sample_rows.append(normalized)
            if total_rows <= MAX_ANALYSIS_ROWS:
                for i, col in enumerate(columns):
                    val = row[i] if i < len(row) else None
                    if val is None or (isinstance(val, str) and val == ""):
                        missing_counts[col] += 1

        dataframe = pd.DataFrame(sample_rows, columns=columns)
        return dataframe, total_rows, missing_counts
    finally:
        workbook.close()


def _sanitize_sample_rows(dataframe: pd.DataFrame) -> list[dict]:
    """Convert sample rows to JSON-serializable primitives (handles NaN/NaT/Timestamps)."""
    head_df = dataframe.head(15).copy()
    head_df = head_df.astype(object).where(pd.notnull(head_df), None)
    records = head_df.to_dict(orient="records")
    sanitized: list[dict] = []
    for row in records:
        clean_row = {}
        for k, v in row.items():
            if hasattr(v, "isoformat"):
                clean_row[str(k)] = v.isoformat()
            elif isinstance(v, (str, int, float, bool)) or v is None:
                clean_row[str(k)] = v
            else:
                clean_row[str(k)] = str(v)
        sanitized.append(clean_row)
    return sanitized


class DatasetAnalyzer:
    @staticmethod
    def analyze(path: str) -> dict:
        if is_s3_path(path):
            suffix = Path(path).suffix.lower() or ".csv"
            with download_s3_to_tempfile(path, suffix=suffix) as temp_path:
                return DatasetAnalyzer._analyze_local(temp_path)
        return DatasetAnalyzer._analyze_local(path)

    @staticmethod
    def _build_summary_from_dataframe(
        dataframe: pd.DataFrame,
        total_rows: int,
        missing_values: dict[str, int],
        detected_delimiter: str | None = None,
    ) -> dict:
        column_names = [str(c) for c in dataframe.columns]
        sample_df = dataframe.head(MAX_SAMPLE_ROWS) if len(dataframe) > MAX_SAMPLE_ROWS else dataframe
        dataset_info = {
            "rows": int(total_rows),
            "columns": int(sample_df.shape[1]),
            "column_names": column_names,
            "column_types": {str(k): str(v) for k, v in sample_df.dtypes.to_dict().items()},
            "missing_values": missing_values,
            "sample_rows": _sanitize_sample_rows(sample_df),
        }
        if detected_delimiter is not None:
            dataset_info["delimiter"] = detected_delimiter

        dataset_info["problem_type"] = detect_problem_type(sample_df)
        dataset_info["domain"] = detect_domain(sample_df)
        dataset_info["complexity"] = detect_complexity(sample_df, total_rows)
        suggested_target, suggested_reason = suggest_target_column(sample_df)
        if suggested_target:
            dataset_info["suggested_target_column"] = suggested_target
            dataset_info["suggested_target_reason"] = suggested_reason
        numeric_summary = compute_numeric_summary(sample_df)
        if numeric_summary:
            dataset_info["numeric_summary"] = numeric_summary
        return dataset_info

    @staticmethod
    def _analyze_local(path: str) -> dict:
        suffix = Path(path).suffix.lower()
        dataframe: pd.DataFrame | None = None
        detected_delimiter: str | None = None

        if suffix == ".csv":
            delimiter = _detect_csv_delimiter(path)
            detected_delimiter = delimiter
            total_rows = _count_csv_rows(path)
            dataframe = pd.read_csv(path, sep=delimiter, nrows=MAX_SAMPLE_ROWS, low_memory=True)
            column_names = [str(c) for c in dataframe.columns]
            if total_rows > MAX_SAMPLE_ROWS:
                missing_values = _compute_csv_missing_values(path, column_names, sep=delimiter)
            else:
                missing_values = {str(k): int(v) for k, v in dataframe.isnull().sum().to_dict().items()}
        elif suffix in {".xlsx", ".xlsm"}:
            dataframe, total_rows, missing_values = _analyze_xlsx_streaming(path)
        elif suffix == ".xls":
            dataframe = pd.read_excel(path, nrows=MAX_SAMPLE_ROWS)
            total_rows = int(dataframe.shape[0])
            missing_values = {str(k): int(v) for k, v in dataframe.isnull().sum().to_dict().items()}
        else:
            from services.profilers import profile_complex_dataset

            _, summary, _ = profile_complex_dataset(path, Path(path).name)
            return summary

        return DatasetAnalyzer._build_summary_from_dataframe(
            dataframe, total_rows, missing_values, detected_delimiter=detected_delimiter
        )


async def analyze_dataset_async(path: str) -> dict:
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(_executor, DatasetAnalyzer.analyze, path)


def summary_looks_unsplit(summary: dict | None) -> bool:
    """Return True if a stored summary collapsed all CSV columns into a single delimited header."""
    if not summary:
        return False
    cols = summary.get("column_names") or []
    return len(cols) == 1 and isinstance(cols[0], str) and any(d in cols[0] for d in (";", "\t", "|"))


_TARGET_KEYWORDS = (
    "target",
    "label",
    "class",
    "outcome",
    "output",
    "churn",
    "survived",
    "cardio",
    "diagnosis",
    "disease",
    "fraud",
    "default",
    "Exited".lower(),
    "price",
    "salary",
    "sales",
    "revenue",
    "income",
    "score",
    "rating",
    "status",
    "result",
    "approved",
    "purchased",
    "response",
)

_ID_TOKENS = ("id", "uuid", "guid", "index", "key", "unnamed")


def _is_id_like_column(col_name: str, series: pd.Series) -> bool:
    lower = col_name.strip().lower()
    if lower in _ID_TOKENS or lower.endswith("_id") or lower.startswith("id_"):
        return True
    if len(series) >= 20 and pd.api.types.is_integer_dtype(series.dtype):
        unique_ratio = series.nunique(dropna=True) / max(1, series.notna().sum())
        if unique_ratio > 0.98 and series.is_monotonic_increasing:
            return True
    return False


def suggest_target_column(df: pd.DataFrame) -> tuple[str | None, str | None]:
    """Heuristically suggest the most likely ML target column and a brief explanation."""
    if df.empty or len(df.columns) == 0:
        return None, None

    sample = df.head(1000)
    cols = [str(c) for c in sample.columns]

    # 1. Exact/substring match against well-known target column names.
    for col in reversed(cols):
        lower = col.strip().lower()
        if lower == "y":
            return col, "Named 'y', the standard ML target convention."
        if _is_id_like_column(col, sample[col]):
            continue
        for kw in _TARGET_KEYWORDS:
            if lower == kw or lower.endswith(f"_{kw}") or lower.startswith(f"{kw}_"):
                n_unique = int(sample[col].nunique(dropna=True))
                if n_unique <= 1:
                    continue
                if n_unique == 2:
                    return col, f"Matches target keyword '{kw}' with 2 binary classes."
                if n_unique < 20:
                    return col, f"Matches target keyword '{kw}' with {n_unique} discrete classes."
                return col, f"Matches target keyword '{kw}' with continuous values."

    # 2. Fallback to the last non-ID, non-constant column.
    for col in reversed(cols):
        if _is_id_like_column(col, sample[col]):
            continue
        n_unique = int(sample[col].nunique(dropna=True))
        if n_unique <= 1:
            continue
        if n_unique == 2:
            return col, "Last non-ID column; binary values make it a strong classification target."
        if n_unique < 20:
            return col, f"Last non-ID column with {n_unique} distinct classes."
        if pd.api.types.is_numeric_dtype(sample[col].dtype):
            return col, "Last non-ID numeric column; suitable for regression."
        return col, "Last non-ID column in the dataset."

    return cols[-1], "Defaulted to the final column in the dataset."


def compute_numeric_summary(df: pd.DataFrame, max_cols: int = 12) -> dict[str, dict[str, float | int]]:
    """Compute compact descriptive statistics for numeric columns for UI profiles and EDA reports."""
    stats: dict[str, dict[str, float | int]] = {}
    if df.empty:
        return stats
    for col in df.columns:
        if len(stats) >= max_cols:
            break
        series = df[col]
        if not pd.api.types.is_numeric_dtype(series.dtype) or pd.api.types.is_bool_dtype(series.dtype):
            continue
        valid = series.dropna()
        if valid.empty:
            continue
        try:
            col_stats = {
                "count": int(valid.count()),
                "unique": int(valid.nunique()),
                "mean": round(float(valid.mean()), 4),
                "std": round(float(valid.std()), 4) if len(valid) > 1 else 0.0,
                "min": round(float(valid.min()), 4),
                "median": round(float(valid.median()), 4),
                "max": round(float(valid.max()), 4),
            }
            if all(not math.isnan(v) and not math.isinf(v) for v in col_stats.values() if isinstance(v, float)):
                stats[str(col)] = col_stats
        except (TypeError, ValueError):
            continue
    return stats


def detect_problem_type(df: pd.DataFrame) -> str:
    if df.empty or len(df.columns) == 0:
        return "classification"

    sample = df.head(1000)
    target = sample.columns[-1]
    target_dtype = sample[target].dtype
    n_unique = sample[target].nunique()

    if target_dtype == "object" or str(target_dtype) in {"str", "string"}:
        avg_text_length = sample[target].dropna().astype(str).str.len().mean()
        if pd.notna(avg_text_length) and avg_text_length > 100:
            return "text_generation"
        return "classification"

    if pd.api.types.is_datetime64_any_dtype(sample[target]):
        return "time_series_forecasting"

    if n_unique < 20:
        return "classification"

    return "regression"


def detect_domain(df: pd.DataFrame) -> str:
    columns = " ".join(str(c) for c in df.columns).lower()
    n_samples = len(df)
    n_features = len(df.columns)

    if any(word in columns for word in ["image", "pixel", "img", "path", "url"]):
        return "computer_vision"

    if any(word in columns for word in ["date", "timestamp", "datetime", "year", "month", "day", "hour", "minute"]):
        return "time_series"

    if any(word in columns for word in ["text", "review", "comment", "description", "content", "article", "body", "title", "message"]):
        return "nlp"

    if n_samples > 50000 and n_features > 100:
        return "deep_learning"

    sample = df.head(500)
    text_columns = 0
    for col in sample.columns:
        if sample[col].dtype == "object" or str(sample[col].dtype) in {"str", "string"}:
            mean_len = sample[col].dropna().astype(str).str.len().mean()
            if pd.notna(mean_len) and mean_len > 50:
                text_columns += 1
    if text_columns > 0:
        return "nlp"

    return "tabular"


async def analyze_any_dataset_async(path: str, display_name: str | None = None) -> tuple[str, dict, list[dict]]:
    """Dispatch analysis to tabular analyzer or complex modality profilers."""
    import asyncio
    from pathlib import Path as _Path
    from constants import resolve_modality_for_extension

    name = display_name or _Path(path).name
    modality = resolve_modality_for_extension(_Path(name).suffix.lower())
    if modality == "tabular":
        summary = await analyze_dataset_async(path)
        return "tabular", summary, []

    from services.profilers import profile_complex_dataset

    return await asyncio.to_thread(profile_complex_dataset, path, name)


def detect_complexity(df: pd.DataFrame, total_rows: int | None = None) -> str:
    n_samples = total_rows if total_rows is not None else len(df)

    if n_samples > 100000:
        return "large"
    if n_samples > 10000:
        return "medium"
    return "small"


def analyze_dataset_file(path: str) -> dict:
    return DatasetAnalyzer.analyze(path)


def _sanitize_cell_value(value):
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    if isinstance(value, float):
        if math.isnan(value) or math.isinf(value):
            return None
        return value
    if isinstance(value, int):
        return value
    if hasattr(value, "item"):
        try:
            item = value.item()
            return _sanitize_cell_value(item)
        except Exception:
            pass
    if hasattr(value, "isoformat"):
        try:
            return value.isoformat()
        except Exception:
            pass
    try:
        if pd.isna(value):
            return None
    except (TypeError, ValueError):
        pass
    if isinstance(value, str):
        return value if value != "" else None
    return str(value)


def _load_dataframe_for_grid(path: str, max_rows: int = MAX_EDITABLE_ROWS) -> tuple[pd.DataFrame, bool]:
    suffix = Path(path).suffix.lower()
    if suffix == ".csv":
        delimiter = _detect_csv_delimiter(path)
        total_rows = _count_csv_rows(path)
        truncated = total_rows > max_rows
        df = pd.read_csv(path, sep=delimiter, nrows=max_rows, low_memory=False)
        return df, truncated
    if suffix in {".xlsx", ".xlsm", ".xls"}:
        df = pd.read_excel(path, nrows=max_rows + 1)
        truncated = len(df) > max_rows
        if truncated:
            df = df.iloc[:max_rows].copy()
        return df, truncated
    raise ValueError(f"Unsupported tabular grid file extension: {suffix or 'unknown'}")


def _missing_mask_for_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    """Boolean DataFrame where True means cell is NaN/None/empty/whitespace-only string."""
    mask = df.isna()
    for col in df.columns:
        s = df[col]
        if s.dtype == "object" or str(s.dtype) in {"str", "string"}:
            non_null = ~mask[col]
            if not non_null.any():
                continue
            empty_fast = s.eq("") & non_null
            # Only scan for whitespace-only entries via slower strip when non-empty strings exist.
            try:
                ws_only = s.str.isspace().fillna(False) & non_null
                mask[col] = mask[col] | empty_fast | ws_only
            except Exception:
                mask[col] = mask[col] | empty_fast | (s.astype(str).str.strip().eq("") & non_null)
    return mask


ALLOWED_FILTER_OPS = frozenset(
    {
        "contains",
        "equals",
        "not_equals",
        "starts_with",
        "in",
        "eq",
        "neq",
        "gt",
        "gte",
        "lt",
        "lte",
        "between",
        "is_missing",
        "is_not_missing",
    }
)
ALLOWED_SEARCH_MODES = frozenset({"contains", "exact", "regex"})
MAX_UNIQUE_VALUES_PER_COL = 20
MAX_UNIQUE_VALUE_COLS = 60
MAX_UNIQUE_VALUE_LEN = 80


def _compute_column_values(df: pd.DataFrame, missing_mask: pd.DataFrame, columns: list[str]) -> dict[str, list[str]]:
    """Return up to MAX_UNIQUE_VALUES_PER_COL top non-missing values per column for filter popovers."""
    result: dict[str, list[str]] = {}
    for col in columns[:MAX_UNIQUE_VALUE_COLS]:
        valid = df[col][~missing_mask[col]]
        if valid.empty:
            result[col] = []
            continue
        top = valid.astype(str).str.strip().value_counts().head(MAX_UNIQUE_VALUES_PER_COL)
        result[col] = [val[:MAX_UNIQUE_VALUE_LEN] for val in top.index.tolist() if val]
    return result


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


def _build_column_filter_mask(
    df: pd.DataFrame,
    missing_mask: pd.DataFrame,
    column: str,
    op: str,
    value: object = None,
    value2: object = None,
    values: list | None = None,
) -> pd.Series:
    """Build a safe boolean Series mask for a single column filter (no eval/query)."""
    if op not in ALLOWED_FILTER_OPS:
        raise ValueError(f"Unsupported filter operator: {op!r}")

    col_missing = missing_mask[column]
    series = df[column]

    if op == "is_missing":
        return col_missing
    if op == "is_not_missing":
        return ~col_missing

    if op == "in":
        target_values = {str(v).strip() for v in (values or []) if v is not None}
        if not target_values:
            return pd.Series(True, index=df.index)
        str_series = series.astype(str).str.strip()
        return (~col_missing) & str_series.isin(target_values)

    if op in {"contains", "equals", "not_equals", "starts_with"}:
        needle = "" if value is None else str(value).strip().lower()
        if not needle:
            return pd.Series(True, index=df.index)
        lower_str = series.astype(str).str.strip().str.lower()
        if op == "contains":
            return (~col_missing) & lower_str.str.contains(needle, regex=False, na=False)
        if op == "starts_with":
            return (~col_missing) & lower_str.str.startswith(needle, na=False)
        if op == "equals":
            return (~col_missing) & lower_str.eq(needle)
        return col_missing | (~lower_str.eq(needle))

    numeric = pd.to_numeric(series, errors="coerce")
    if op == "between":
        low = _parse_numeric_bound(value, "value")
        high = _parse_numeric_bound(value2, "value2")
        if low > high:
            low, high = high, low
        return numeric.ge(low) & numeric.le(high)

    bound = _parse_numeric_bound(value, "value")
    if op == "eq":
        return numeric.eq(bound)
    if op == "neq":
        return numeric.isna() | (~numeric.eq(bound))
    if op == "gt":
        return numeric.gt(bound)
    if op == "gte":
        return numeric.ge(bound)
    if op == "lt":
        return numeric.lt(bound)
    if op == "lte":
        return numeric.le(bound)
    raise ValueError(f"Unsupported filter operator: {op!r}")


def _read_dataset_rows_local(
    path: str,
    page: int = 1,
    page_size: int = 50,
    missing_only: bool = False,
    missing_column: str | None = None,
    search: str | None = None,
    search_mode: str = "contains",
    column_filters: list[dict] | None = None,
    sort_by: str | None = None,
    sort_dir: str = "asc",
) -> dict:
    if search_mode not in ALLOWED_SEARCH_MODES:
        raise ValueError(f"Unsupported search_mode: {search_mode!r}")

    df, truncated = _load_dataframe_for_grid(path)
    df.columns = [str(c) for c in df.columns]
    columns = list(df.columns)
    column_types = {col: str(df[col].dtype) for col in columns}
    total_rows = len(df)

    needs_missing_mask = bool(missing_column or missing_only or column_filters)
    meta_key: tuple[str, int, int] | None = None
    cached_meta: dict | None = None
    try:
        st = os.stat(path)
        meta_key = (os.path.abspath(path), st.st_mtime_ns, st.st_size)
        with _PANDAS_META_LOCK:
            cached_meta = _PANDAS_META_CACHE.get(meta_key)
            if cached_meta is not None:
                _PANDAS_META_CACHE.move_to_end(meta_key)
    except OSError:
        meta_key = None

    if cached_meta is not None and not needs_missing_mask:
        missing_mask = pd.DataFrame(index=df.index)
        missing_counts = cached_meta["missing_counts"]
        any_missing_series = pd.Series(False, index=df.index)
        total_missing_rows = cached_meta["total_missing_rows"]
        column_values = cached_meta["column_values"]
    elif columns:
        missing_mask = _missing_mask_for_dataframe(df)
        if cached_meta is not None:
            missing_counts = cached_meta["missing_counts"]
            total_missing_rows = cached_meta["total_missing_rows"]
            column_values = cached_meta["column_values"]
            any_missing_series = missing_mask.any(axis=1) if missing_only else pd.Series(False, index=df.index)
        else:
            missing_counts = {col: int(missing_mask[col].sum()) for col in columns}
            any_missing_series = missing_mask.any(axis=1)
            total_missing_rows = int(any_missing_series.sum())
            column_values = _compute_column_values(df, missing_mask, columns)
            if meta_key is not None:
                with _PANDAS_META_LOCK:
                    if meta_key in _PANDAS_META_CACHE:
                        _PANDAS_META_CACHE.move_to_end(meta_key)
                    elif len(_PANDAS_META_CACHE) >= _PANDAS_META_CACHE_MAX:
                        _PANDAS_META_CACHE.popitem(last=False)
                    _PANDAS_META_CACHE[meta_key] = {
                        "missing_counts": missing_counts,
                        "total_missing_rows": total_missing_rows,
                        "column_values": column_values,
                    }
    else:
        missing_mask = pd.DataFrame(index=df.index)
        missing_counts = {}
        any_missing_series = pd.Series(dtype=bool)
        total_missing_rows = 0
        column_values = {}

    row_mask = pd.Series(True, index=df.index)

    if missing_column and missing_column in columns:
        row_mask = row_mask & missing_mask[missing_column]
    elif missing_only and columns:
        row_mask = row_mask & any_missing_series

    if column_filters and columns:
        for spec in column_filters:
            if not isinstance(spec, dict):
                raise ValueError("Each column filter must be an object")
            col = spec.get("column")
            op = spec.get("op")
            if not isinstance(col, str) or col not in columns:
                continue
            if not isinstance(op, str):
                raise ValueError(f"Missing filter operator for column {col!r}")
            col_mask = _build_column_filter_mask(
                df,
                missing_mask,
                column=col,
                op=op,
                value=spec.get("value"),
                value2=spec.get("value2"),
                values=spec.get("values") if isinstance(spec.get("values"), list) else None,
            )
            row_mask = row_mask & col_mask

    filtered = df.loc[row_mask]

    if search and search.strip() and columns:
        raw_search = search.strip()
        needle = raw_search.lower()
        str_match = pd.Series(False, index=filtered.index)
        if search_mode == "regex":
            try:
                compiled = re.compile(raw_search, re.IGNORECASE)
            except re.error as exc:
                raise ValueError(f"Invalid regular expression: {exc}") from exc
            import warnings

            with warnings.catch_warnings():
                warnings.filterwarnings("ignore", message=".*match groups.*", category=UserWarning)
                for col in columns:
                    str_match = str_match | filtered[col].astype(str).str.contains(compiled, regex=True, na=False)
        elif search_mode == "exact":
            for col in columns:
                str_match = str_match | filtered[col].astype(str).str.strip().str.lower().eq(needle)
        else:
            for col in columns:
                str_match = str_match | filtered[col].astype(str).str.lower().str.contains(needle, regex=False, na=False)
        filtered = filtered.loc[str_match]

    if sort_by and sort_by in columns:
        ascending = sort_dir != "desc"
        filtered = filtered.sort_values(by=sort_by, ascending=ascending, na_position="last", kind="mergesort")

    filtered_rows = len(filtered)
    total_pages = max(1, math.ceil(filtered_rows / page_size)) if filtered_rows > 0 else 1
    safe_page = min(max(1, page), total_pages)
    start = (safe_page - 1) * page_size
    end = start + page_size
    page_df = filtered.iloc[start:end]

    orig_indices = page_df.index.tolist()
    records = page_df.to_dict(orient="records")
    rows_out = [
        {
            "row_index": int(orig_idx),
            "values": {col: _sanitize_cell_value(rec[col]) for col in columns},
        }
        for orig_idx, rec in zip(orig_indices, records)
    ]

    return {
        "columns": columns,
        "column_types": column_types,
        "missing_counts": missing_counts,
        "column_values": column_values,
        "total_rows": total_rows,
        "filtered_rows": filtered_rows,
        "total_missing_rows": total_missing_rows,
        "page": safe_page,
        "page_size": page_size,
        "total_pages": total_pages,
        "rows": rows_out,
        "truncated": truncated,
    }


def read_dataset_rows(
    path: str,
    page: int = 1,
    page_size: int = 50,
    missing_only: bool = False,
    missing_column: str | None = None,
    search: str | None = None,
    search_mode: str = "contains",
    column_filters: list[dict] | None = None,
    sort_by: str | None = None,
    sort_dir: str = "asc",
) -> dict:
    if is_s3_path(path):
        suffix = Path(path).suffix.lower() or ".csv"
        with download_s3_to_tempfile(path, suffix=suffix) as temp_path:
            return _read_dataset_rows_local(
                temp_path,
                page=page,
                page_size=page_size,
                missing_only=missing_only,
                missing_column=missing_column,
                search=search,
                search_mode=search_mode,
                column_filters=column_filters,
                sort_by=sort_by,
                sort_dir=sort_dir,
            )
    fast_path = get_fast_readable_path(path)
    if Path(fast_path).suffix.lower() == ".csv":
        delimiter, total_source_rows = _get_cached_csv_info(fast_path)
        duck_result = read_dataset_rows_duckdb(
            fast_path,
            total_source_rows=total_source_rows,
            delimiter=delimiter,
            page=page,
            page_size=page_size,
            missing_only=missing_only,
            missing_column=missing_column,
            search=search,
            search_mode=search_mode,
            column_filters=column_filters,
            sort_by=sort_by,
            sort_dir=sort_dir,
            max_rows=MAX_EDITABLE_ROWS,
        )
        if duck_result is not None:
            return duck_result
    return _read_dataset_rows_local(
        fast_path,
        page=page,
        page_size=page_size,
        missing_only=missing_only,
        missing_column=missing_column,
        search=search,
        search_mode=search_mode,
        column_filters=column_filters,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )


async def read_dataset_rows_async(
    path: str,
    page: int = 1,
    page_size: int = 50,
    missing_only: bool = False,
    missing_column: str | None = None,
    search: str | None = None,
    search_mode: str = "contains",
    column_filters: list[dict] | None = None,
    sort_by: str | None = None,
    sort_dir: str = "asc",
) -> dict:
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(
        _executor,
        lambda: read_dataset_rows(
            path,
            page=page,
            page_size=page_size,
            missing_only=missing_only,
            missing_column=missing_column,
            search=search,
            search_mode=search_mode,
            column_filters=column_filters,
            sort_by=sort_by,
            sort_dir=sort_dir,
        ),
    )


def _coerce_edit_value(value, target_dtype):
    if value is None:
        return None
    if isinstance(value, str) and value.strip() == "":
        return None
    dtype_str = str(target_dtype).lower()
    if isinstance(value, str):
        stripped = value.strip()
        if stripped.lower() in {"null", "none", "nan"}:
            return None
        if any(tok in dtype_str for tok in ("int", "float")):
            try:
                num = float(stripped)
                if "int" in dtype_str and num.is_integer():
                    return int(num)
                return num
            except ValueError:
                return stripped
        if "bool" in dtype_str:
            if stripped.lower() in {"true", "1", "yes"}:
                return True
            if stripped.lower() in {"false", "0", "no"}:
                return False
        return value
    return value


def _apply_edits_to_dataframe(
    df: pd.DataFrame,
    edits: list[dict],
    delete_rows: list[int],
    add_rows: list[dict],
) -> tuple[pd.DataFrame, int, int, int]:
    df.columns = [str(c) for c in df.columns]
    columns = list(df.columns)
    col_to_idx = {col: idx for idx, col in enumerate(columns)}
    original_dtypes = {col: df[col].dtype for col in columns}
    # Only cast touched columns to object instead of cloning the entire DataFrame as Python objects.
    work = df.copy()
    touched_cols: set[str] = set()

    applied_edits = 0
    for edit in edits:
        row_idx = int(edit["row_index"])
        col = str(edit["column"])
        if col not in col_to_idx:
            raise ValueError(f"Unknown column: {col}")
        if row_idx < 0 or row_idx >= len(work):
            raise ValueError(f"Row index out of bounds: {row_idx}")
        if col not in touched_cols:
            work[col] = work[col].astype(object)
            touched_cols.add(col)
        coerced = _coerce_edit_value(edit.get("value"), original_dtypes[col])
        work.iat[row_idx, col_to_idx[col]] = coerced
        applied_edits += 1

    rows_to_delete = sorted({int(r) for r in delete_rows if 0 <= int(r) < len(work)}, reverse=True)
    deleted_count = 0
    if rows_to_delete:
        work = work.drop(work.index[rows_to_delete]).reset_index(drop=True)
        deleted_count = len(rows_to_delete)

    added_count = 0
    if add_rows:
        new_records = []
        for row_payload in add_rows:
            values = row_payload.get("values") or {}
            record = {
                col: _coerce_edit_value(values.get(col), original_dtypes[col])
                for col in columns
            }
            new_records.append(record)
        new_df = pd.DataFrame(new_records, columns=columns)
        work = pd.concat([work, new_df], ignore_index=True)
        added_count = len(new_records)
        touched_cols.update(columns)

    # Restore clean numeric/bool dtypes only on columns that were actually modified.
    for col in touched_cols:
        non_null = work[col].dropna()
        if len(non_null) == 0:
            continue
        if any(tok in str(original_dtypes[col]).lower() for tok in ("int", "float")):
            try:
                work[col] = pd.to_numeric(work[col], errors="raise")
            except (ValueError, TypeError):
                pass

    return work, applied_edits, deleted_count, added_count


def _write_dataframe_to_path(df: pd.DataFrame, target_path: str, suffix: str, sep: str = ",") -> None:
    if suffix == ".csv":
        df.to_csv(target_path, index=False, sep=sep)
    elif suffix in {".xlsx", ".xlsm"}:
        df.to_excel(target_path, index=False)
    else:
        df.to_csv(target_path, index=False, sep=sep)


def _edit_local_dataset_file(
    path: str,
    edits: list[dict],
    delete_rows: list[int],
    add_rows: list[dict],
) -> dict:
    suffix = Path(path).suffix.lower() or ".csv"
    delimiter = _detect_csv_delimiter(path) if suffix == ".csv" else ","
    df, truncated = _load_dataframe_for_grid(path)
    if truncated:
        raise ValueError(
            f"Dataset exceeds the inline editing limit of {MAX_EDITABLE_ROWS:,} rows. Download it to edit locally."
        )
    updated_df, applied_edits, deleted_count, added_count = _apply_edits_to_dataframe(
        df, edits, delete_rows, add_rows
    )
    parent_dir = str(Path(path).parent)
    fd, temp_out = tempfile.mkstemp(dir=parent_dir, suffix=suffix)
    os.close(fd)
    try:
        _write_dataframe_to_path(updated_df, temp_out, suffix, sep=delimiter)
        os.replace(temp_out, path)
        invalidate_excel_sidecar(path)
        file_size = os.path.getsize(path)
    except Exception:
        if os.path.exists(temp_out):
            os.remove(temp_out)
        raise

    # Build summary directly from the in-memory updated DataFrame (no redundant disk re-read).
    missing_values = {str(k): int(v) for k, v in updated_df.isnull().sum().to_dict().items()}
    summary = DatasetAnalyzer._build_summary_from_dataframe(
        updated_df,
        total_rows=int(len(updated_df)),
        missing_values=missing_values,
        detected_delimiter=delimiter if suffix == ".csv" else None,
    )
    if suffix == ".csv":
        ensure_parquet_sidecar(path, delimiter=delimiter, max_rows=MAX_EDITABLE_ROWS)
    return {
        "file_size": int(file_size),
        "applied_edits": applied_edits,
        "deleted_rows": deleted_count,
        "added_rows": added_count,
        "summary": summary,
    }


async def edit_dataset_file_async(
    local_path: str,
    edits: list[dict],
    delete_rows: list[int],
    add_rows: list[dict],
) -> dict:
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(
        _executor,
        lambda: _edit_local_dataset_file(local_path, edits, delete_rows, add_rows),
    )
