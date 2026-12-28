"""Safe, deterministic ad-hoc dataset query runner for chat tool calls.

Executes structured pandas filters and aggregations directly on the user's
uploaded dataset without ever calling ``eval()`` or ``exec()`` on LLM output.
All heavy pandas I/O runs off the FastAPI event loop via ``asyncio.to_thread``.
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
from typing import Any

import pandas as pd

from services.dataset_analyzer import _detect_csv_delimiter, get_fast_readable_path
from services.duckdb_engine import run_dataset_query_duckdb
from services.experiment_service import _load_dataframe
from utils.storage import download_s3_to_tempfile, is_s3_path, resolve_storage_path

logger = logging.getLogger(__name__)

MAX_FILTERS = 10
MAX_SAMPLE_ROWS = 10
MAX_VALUE_COUNTS = 15

ALLOWED_OPERATIONS = frozenset(
    {"count", "summary", "value_counts", "missing", "sample", "nunique"}
)
ALLOWED_OPS = frozenset(
    {"lt", "lte", "gt", "gte", "eq", "neq", "contains", "isnull", "notnull"}
)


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

    # eq / neq: compare numerically when both sides parse as numbers, else string compare
    try:
        num_val = float(value)
        num_series = pd.to_numeric(series, errors="coerce")
        if num_series.notna().any():
            eq_mask = num_series == num_val
            return eq_mask if op == "eq" else ~eq_mask
    except (TypeError, ValueError):
        pass

    str_series = series.astype(str).str.strip().str.lower()
    str_val = str(value).strip().lower()
    eq_mask = series.notna() & (str_series == str_val)
    return eq_mask if op == "eq" else ~eq_mask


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
    return result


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
        f"Operation: {payload.get('operation')} | Total rows: {payload.get('total_rows')} | "
        f"Matching rows: {payload.get('matching_rows')} ({payload.get('match_pct')}%) | "
        f"Runtime: {payload.get('duration_ms', 0)} ms",
    ]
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
