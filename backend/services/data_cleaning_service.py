"""Context-aware data quality trap auditor and safe dataset cleaning engine.

Detects domain-specific data quality traps (illegal ages in years OR days,
negative prices/counts/body measurements, cross-column inversions like ap_hi < ap_lo,
sentinel placeholders like -999/9999/'unknown', currency/percent numeric strings,
case/whitespace drift, exact duplicates, constant columns, high missingness, IQR outliers)
and executes previewable, atomic, recipe-tracked cleaning transforms off the event loop.
"""

from __future__ import annotations

import asyncio
import logging
import os
import re
import tempfile
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from services.dataset_analyzer import (
    DatasetAnalyzer,
    _detect_csv_delimiter,
    _write_dataframe_to_path,
    get_fast_readable_path,
    invalidate_excel_sidecar,
)
from services.duckdb_engine import ensure_parquet_sidecar

logger = logging.getLogger(__name__)

MAX_CLEANABLE_ROWS = 200_000
MAX_RECIPE_STEPS = 50
MAX_PREVIEW_DIFF_ROWS = 8

SENTINEL_NUMBERS = (-999999, -99999, -9999, -999, -99, 99999, 999999, 9999)
SENTINEL_STRINGS = frozenset(
    {"n/a", "na", "null", "none", "unknown", "?", "--", "-", "missing", "nan", "tbd", "nil", ""}
)
NON_NEGATIVE_COL_RE = re.compile(
    r"\b(price|cost|salary|income|revenue|amount|fare|fee|charge|height|weight|bmi|"
    r"area|sqft|size|count|qty|quantity|bed|bath|room|stories|parking|distance|"
    r"duration|tenure|ap_hi|ap_lo|systolic|diastolic|chol|glucose|score|total_charges)\b",
    re.IGNORECASE,
)
PERCENT_COL_RE = re.compile(r"(percent|pct|_rate$|discount_pct|ratio_pct)", re.IGNORECASE)
CURRENCY_STR_RE = re.compile(r"^\s*[-+]?[$€£¥]?\s*\d{1,3}(?:,\d{3})*(?:\.\d+)?\s*%?\s*$")

ALLOWED_CLEANING_OPS = frozenset(
    {
        "drop_duplicates",
        "trim_normalize_text",
        "replace_sentinels",
        "parse_numeric_strings",
        "impute_nulls",
        "cap_outliers_iqr",
        "drop_invalid_range",
        "cap_range",
        "drop_column",
        "rename_column",
        "cast_column",
    }
)


def _load_cleanable_dataframe(local_path: str) -> tuple[pd.DataFrame, str, str]:
    fast_path = get_fast_readable_path(local_path)
    suffix = Path(fast_path).suffix.lower() or ".csv"
    delimiter = _detect_csv_delimiter(fast_path) if suffix == ".csv" else ","
    if suffix == ".csv":
        df = pd.read_csv(fast_path, sep=delimiter, nrows=MAX_CLEANABLE_ROWS + 1, low_memory=False)
    elif suffix in {".xlsx", ".xls", ".xlsm"}:
        df = pd.read_excel(fast_path, nrows=MAX_CLEANABLE_ROWS + 1)
    else:
        raise ValueError(f"Unsupported dataset format for cleaning: {suffix}")
    if len(df) > MAX_CLEANABLE_ROWS:
        raise ValueError(
            f"Dataset exceeds the in-app cleaning limit of {MAX_CLEANABLE_ROWS:,} rows. Download it to clean locally."
        )
    return df, suffix, delimiter


def _json_safe(val: Any) -> Any:
    if val is None:
        return None
    if isinstance(val, (bool, int, str)):
        return val
    if isinstance(val, float):
        if np.isnan(val) or np.isinf(val):
            return None
        return round(val, 4)
    if hasattr(val, "item"):
        try:
            return _json_safe(val.item())
        except Exception:
            pass
    return str(val)


def _is_age_in_days(series: pd.Series) -> bool:
    num = pd.to_numeric(series, errors="coerce").dropna()
    if num.empty:
        return False
    return float(num.max()) > 250 or float(num.median()) > 1000


def audit_dataset_traps(df: pd.DataFrame) -> dict[str, Any]:
    """Scan a DataFrame for domain-specific data quality traps and suggest 1-click fixes."""
    total_rows = int(len(df))
    total_cols = int(len(df.columns))
    traps: list[dict[str, Any]] = []

    if total_rows == 0 or total_cols == 0:
        return {"score": 100, "total_rows": total_rows, "total_cols": total_cols, "traps": []}

    def _add_trap(
        *,
        trap_id: str,
        severity: str,
        category: str,
        column: str | None,
        title: str,
        detail: str,
        affected_rows: int,
        suggested_action: dict[str, Any] | None = None,
    ) -> None:
        pct = round((affected_rows / total_rows) * 100, 2) if total_rows > 0 else 0.0
        traps.append(
            {
                "id": trap_id,
                "severity": severity,
                "category": category,
                "column": column,
                "title": title,
                "detail": detail,
                "affected_rows": int(affected_rows),
                "affected_pct": pct,
                "suggested_action": suggested_action,
            }
        )

    # 1. Exact duplicates
    dup_count = int(df.duplicated().sum())
    if dup_count > 0:
        _add_trap(
            trap_id="dup_rows",
            severity="warn",
            category="duplicates",
            column=None,
            title=f"{dup_count:,} exact duplicate row(s)",
            detail="Duplicate records inflate metrics and leak between train/validation splits.",
            affected_rows=dup_count,
            suggested_action={"op": "drop_duplicates", "params": {}},
        )

    # 2. Cross-column invariants
    col_lower_map = {str(c).lower(): str(c) for c in df.columns}
    if "ap_hi" in col_lower_map and "ap_lo" in col_lower_map:
        hi_col, lo_col = col_lower_map["ap_hi"], col_lower_map["ap_lo"]
        hi = pd.to_numeric(df[hi_col], errors="coerce")
        lo = pd.to_numeric(df[lo_col], errors="coerce")
        inv = int(((hi < lo) & hi.notna() & lo.notna()).sum())
        if inv > 0:
            _add_trap(
                trap_id="bp_inverted",
                severity="error",
                category="domain_rule",
                column=hi_col,
                title=f"{inv:,} inverted blood pressure row(s) ({hi_col} < {lo_col})",
                detail="Systolic pressure should exceed diastolic pressure; swap or filter corrupted records.",
                affected_rows=inv,
                suggested_action=None,
            )

    # 3. Per-column traps
    for col_raw in df.columns:
        col = str(col_raw)
        col_l = col.lower()
        s = df[col_raw]
        null_count = int(s.isna().sum())
        n_unique = int(s.nunique(dropna=True))

        # Constant column
        if n_unique <= 1 and total_rows > 1:
            _add_trap(
                trap_id=f"const:{col}",
                severity="info",
                category="constant",
                column=col,
                title=f"Constant column '{col}' ({n_unique} unique value)",
                detail="Zero-variance columns add noise and can break scalers or linear models.",
                affected_rows=total_rows,
                suggested_action={"op": "drop_column", "column": col, "params": {}},
            )
            continue

        # Missing values
        if null_count > 0:
            miss_pct = round(null_count / total_rows * 100, 1)
            is_num = pd.api.types.is_numeric_dtype(s)
            _add_trap(
                trap_id=f"miss:{col}",
                severity="error" if miss_pct >= 30 else ("warn" if miss_pct >= 5 else "info"),
                category="missing",
                column=col,
                title=f"'{col}' has {null_count:,} missing values ({miss_pct}%)",
                detail=(
                    f"Impute with {'median' if is_num else 'mode'} or drop rows depending on missingness mechanism."
                ),
                affected_rows=null_count,
                suggested_action={
                    "op": "impute_nulls",
                    "column": col,
                    "params": {"strategy": "median" if is_num else "mode"},
                },
            )

        if pd.api.types.is_numeric_dtype(s) and not pd.api.types.is_bool_dtype(s):
            num = pd.to_numeric(s, errors="coerce").dropna()
            if num.empty:
                continue

            # Age validity (years vs days)
            if col_l in {"age", "patient_age", "user_age", "age_years", "age_days"}:
                in_days = _is_age_in_days(s)
                low_b, high_b, unit = (0.0, 43830.0, "days") if in_days else (0.0, 120.0, "years")
                bad_mask = (pd.to_numeric(s, errors="coerce") < low_b) | (
                    pd.to_numeric(s, errors="coerce") > high_b
                )
                bad_cnt = int(bad_mask.fillna(False).sum())
                if bad_cnt > 0:
                    _add_trap(
                        trap_id=f"age_invalid:{col}",
                        severity="error",
                        category="domain_rule",
                        column=col,
                        title=f"{bad_cnt:,} illegal age value(s) in '{col}' ({unit})",
                        detail=(
                            f"Values fall outside realistic human bounds [{low_b:g}, {high_b:g}] {unit}."
                        ),
                        affected_rows=bad_cnt,
                        suggested_action={
                            "op": "drop_invalid_range",
                            "column": col,
                            "params": {"min_val": low_b, "max_val": high_b},
                        },
                    )
                elif in_days:
                    _add_trap(
                        trap_id=f"age_days_unit:{col}",
                        severity="info",
                        category="unit_hint",
                        column=col,
                        title=f"'{col}' appears to be stored in days (max={float(num.max()):,.0f})",
                        detail="Convert to years (`age / 365.25`) before interpreting thresholds or plotting.",
                        affected_rows=total_rows,
                        suggested_action=None,
                    )

            # Negative values in non-negative columns
            elif NON_NEGATIVE_COL_RE.search(col_l):
                neg_cnt = int((pd.to_numeric(s, errors="coerce") < 0).fillna(False).sum())
                if neg_cnt > 0:
                    _add_trap(
                        trap_id=f"neg:{col}",
                        severity="error",
                        category="domain_rule",
                        column=col,
                        title=f"{neg_cnt:,} negative value(s) in '{col}'",
                        detail=f"'{col}' typically cannot be negative; clip or remove invalid rows.",
                        affected_rows=neg_cnt,
                        suggested_action={
                            "op": "drop_invalid_range",
                            "column": col,
                            "params": {"min_val": 0},
                        },
                    )

            # Percentage out of bounds
            if PERCENT_COL_RE.search(col_l):
                pct_bad = int(
                    ((pd.to_numeric(s, errors="coerce") < 0) | (pd.to_numeric(s, errors="coerce") > 100))
                    .fillna(False)
                    .sum()
                )
                if pct_bad > 0:
                    _add_trap(
                        trap_id=f"pct_oob:{col}",
                        severity="warn",
                        category="domain_rule",
                        column=col,
                        title=f"{pct_bad:,} out-of-range percentage(s) in '{col}'",
                        detail="Expected values between 0 and 100.",
                        affected_rows=pct_bad,
                        suggested_action={
                            "op": "cap_range",
                            "column": col,
                            "params": {"min_val": 0, "max_val": 100},
                        },
                    )

            # Numeric sentinels (-999, 9999, etc.)
            sent_cnt = int(s.isin(SENTINEL_NUMBERS).sum())
            if sent_cnt > 0:
                _add_trap(
                    trap_id=f"sentinel_num:{col}",
                    severity="warn",
                    category="sentinel",
                    column=col,
                    title=f"{sent_cnt:,} sentinel placeholder value(s) in '{col}'",
                    detail="Values like -999, -99, or 9999 often represent disguised missing data.",
                    affected_rows=sent_cnt,
                    suggested_action={"op": "replace_sentinels", "column": col, "params": {}},
                )

            # IQR Outliers
            if len(num) >= 20 and n_unique > 5:
                q1 = float(num.quantile(0.25))
                q3 = float(num.quantile(0.75))
                iqr = q3 - q1
                if iqr > 0:
                    low_f = q1 - 1.5 * iqr
                    high_f = q3 + 1.5 * iqr
                    out_cnt = int(
                        ((pd.to_numeric(s, errors="coerce") < low_f) | (pd.to_numeric(s, errors="coerce") > high_f))
                        .fillna(False)
                        .sum()
                    )
                    if out_cnt > 0 and (out_cnt / total_rows) >= 0.005:
                        _add_trap(
                            trap_id=f"outlier:{col}",
                            severity="info",
                            category="outliers",
                            column=col,
                            title=f"{out_cnt:,} IQR outlier(s) in '{col}'",
                            detail=f"Outside [{low_f:.2f}, {high_f:.2f}] (1.5× IQR). Winsorize/cap or inspect before scaling.",
                            affected_rows=out_cnt,
                            suggested_action={"op": "cap_outliers_iqr", "column": col, "params": {"factor": 1.5}},
                        )
        else:
            # Object / string column hygiene
            non_null = s.dropna().astype(str)
            if non_null.empty:
                continue
            sample = non_null.head(2000)

            # Disguised string sentinels ('unknown', 'N/A', '?')
            sent_str_cnt = int(non_null.str.strip().str.lower().isin(SENTINEL_STRINGS).sum())
            if sent_str_cnt > 0:
                _add_trap(
                    trap_id=f"sentinel_str:{col}",
                    severity="warn",
                    category="sentinel",
                    column=col,
                    title=f"{sent_str_cnt:,} disguised missing string(s) in '{col}'",
                    detail="Contains tokens like 'N/A', 'null', 'unknown', '?', or blank spaces.",
                    affected_rows=sent_str_cnt,
                    suggested_action={"op": "replace_sentinels", "column": col, "params": {}},
                )

            # Whitespace / case drift
            ws_cnt = int((non_null != non_null.str.strip()).sum())
            raw_u = non_null.str.strip().nunique()
            norm_u = non_null.str.strip().str.lower().nunique()
            case_drift = raw_u > norm_u
            if ws_cnt > 0 or case_drift:
                reason = []
                if ws_cnt > 0:
                    reason.append(f"{ws_cnt:,} row(s) have extra whitespace")
                if case_drift:
                    reason.append(f"case drift merges {raw_u} → {norm_u} categories")
                _add_trap(
                    trap_id=f"text_norm:{col}",
                    severity="warn",
                    category="string_hygiene",
                    column=col,
                    title=f"Inconsistent text formatting in '{col}'",
                    detail="; ".join(reason).capitalize() + ".",
                    affected_rows=max(ws_cnt, raw_u - norm_u),
                    suggested_action={
                        "op": "trim_normalize_text",
                        "column": col,
                        "params": {"case": "title" if case_drift and raw_u <= 50 else "none"},
                    },
                )

            # Currency / percent / comma-formatted numbers stored as strings
            matches_num = int(sample.apply(lambda v: bool(CURRENCY_STR_RE.match(v))).sum())
            if len(sample) >= 5 and (matches_num / len(sample)) >= 0.8:
                _add_trap(
                    trap_id=f"numeric_str:{col}",
                    severity="warn",
                    category="type_repair",
                    column=col,
                    title=f"'{col}' stores numeric values as text",
                    detail="Strip currency symbols, commas, or '%' and parse as float for analysis/modeling.",
                    affected_rows=total_rows - null_count,
                    suggested_action={"op": "parse_numeric_strings", "column": col, "params": {}},
                )

    # Sort highest severity & impact first
    sev_rank = {"error": 0, "warn": 1, "info": 2}
    traps.sort(key=lambda t: (sev_rank.get(t["severity"], 3), -t["affected_rows"]))

    penalty = sum(12 if t["severity"] == "error" else (6 if t["severity"] == "warn" else 2) for t in traps)
    score = max(0, min(100, 100 - penalty))
    return {
        "score": score,
        "total_rows": total_rows,
        "total_cols": total_cols,
        "traps": traps[:40],
    }


def apply_cleaning_operation(
    df: pd.DataFrame,
    op: str,
    column: str | None = None,
    params: dict[str, Any] | None = None,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Apply a single validated cleaning transform to a copy of ``df``."""
    op_name = (op or "").strip().lower()
    if op_name not in ALLOWED_CLEANING_OPS:
        raise ValueError(f"Unsupported cleaning operation: {op!r}")
    p = params if isinstance(params, dict) else {}
    work = df.copy()
    before_rows = int(len(work))
    before_cols = int(len(work.columns))

    def _require_col() -> str:
        if not column or column not in work.columns:
            raise ValueError(f"Column {column!r} not found in dataset.")
        return column

    sample_diff: list[dict[str, Any]] = []
    affected_rows = 0
    pandas_code = ""
    summary_note = ""

    if op_name == "drop_duplicates":
        subset = p.get("subset")
        if isinstance(subset, list) and subset:
            valid_sub = [c for c in subset if c in work.columns]
            dup_mask = work.duplicated(subset=valid_sub)
            work = work[~dup_mask].reset_index(drop=True)
            pandas_code = f"df = df.drop_duplicates(subset={valid_sub!r}).reset_index(drop=True)"
        else:
            dup_mask = work.duplicated()
            work = work[~dup_mask].reset_index(drop=True)
            pandas_code = "df = df.drop_duplicates().reset_index(drop=True)"
        affected_rows = int(dup_mask.sum())
        summary_note = f"Dropped {affected_rows:,} duplicate row(s)."

    elif op_name == "drop_column":
        col = _require_col()
        work = work.drop(columns=[col])
        affected_rows = before_rows
        pandas_code = f"df = df.drop(columns=[{col!r}])"
        summary_note = f"Dropped column '{col}'."

    elif op_name == "rename_column":
        col = _require_col()
        new_name = str(p.get("new_name") or "").strip()
        if not new_name:
            raise ValueError("rename_column requires params.new_name.")
        if new_name in work.columns and new_name != col:
            raise ValueError(f"Column '{new_name}' already exists.")
        work = work.rename(columns={col: new_name})
        affected_rows = before_rows
        pandas_code = f"df = df.rename(columns={{{col!r}: {new_name!r}}})"
        summary_note = f"Renamed '{col}' → '{new_name}'."

    elif op_name == "trim_normalize_text":
        col = _require_col()
        case_mode = str(p.get("case") or "none").lower()
        orig_s = work[col]
        new_s = orig_s.where(orig_s.isna(), orig_s.astype(str).str.strip())
        if case_mode == "lower":
            new_s = new_s.where(new_s.isna(), new_s.astype(str).str.lower())
        elif case_mode == "upper":
            new_s = new_s.where(new_s.isna(), new_s.astype(str).str.upper())
        elif case_mode == "title":
            new_s = new_s.where(new_s.isna(), new_s.astype(str).str.title())
        changed = (orig_s.fillna("__OMX_NA__").astype(str) != new_s.fillna("__OMX_NA__").astype(str))
        affected_rows = int(changed.sum())
        for idx in work.index[changed][:MAX_PREVIEW_DIFF_ROWS]:
            sample_diff.append(
                {"row_index": int(idx), "column": col, "before": _json_safe(orig_s.loc[idx]), "after": _json_safe(new_s.loc[idx])}
            )
        work[col] = new_s
        case_code = {"lower": ".str.lower()", "upper": ".str.upper()", "title": ".str.title()"}.get(case_mode, "")
        pandas_code = f"df[{col!r}] = df[{col!r}].astype('string').str.strip(){case_code}"
        summary_note = f"Normalized {affected_rows:,} text value(s) in '{col}'."

    elif op_name == "replace_sentinels":
        col = _require_col()
        orig_s = work[col]
        if pd.api.types.is_numeric_dtype(orig_s):
            mask = orig_s.isin(SENTINEL_NUMBERS)
            pandas_code = f"df.loc[df[{col!r}].isin({list(SENTINEL_NUMBERS)!r}), {col!r}] = np.nan"
        else:
            mask = orig_s.notna() & orig_s.astype(str).str.strip().str.lower().isin(SENTINEL_STRINGS)
            pandas_code = f"df.loc[df[{col!r}].astype(str).str.strip().str.lower().isin({sorted(SENTINEL_STRINGS)!r}), {col!r}] = np.nan"
        affected_rows = int(mask.sum())
        for idx in work.index[mask][:MAX_PREVIEW_DIFF_ROWS]:
            sample_diff.append({"row_index": int(idx), "column": col, "before": _json_safe(orig_s.loc[idx]), "after": None})
        work.loc[mask, col] = np.nan
        summary_note = f"Replaced {affected_rows:,} sentinel value(s) in '{col}' with null."

    elif op_name == "parse_numeric_strings":
        col = _require_col()
        orig_s = work[col]
        cleaned_str = orig_s.astype(str).str.replace(r"[$€£¥,\s%]", "", regex=True)
        parsed = pd.to_numeric(cleaned_str.where(orig_s.notna(), np.nan), errors="coerce")
        changed = orig_s.notna() & (orig_s.astype(str) != parsed.astype(str))
        affected_rows = int(parsed.notna().sum())
        for idx in work.index[changed][:MAX_PREVIEW_DIFF_ROWS]:
            sample_diff.append(
                {"row_index": int(idx), "column": col, "before": _json_safe(orig_s.loc[idx]), "after": _json_safe(parsed.loc[idx])}
            )
        work[col] = parsed
        pandas_code = f"df[{col!r}] = pd.to_numeric(df[{col!r}].astype(str).str.replace(r'[$€£¥,\\s%]', '', regex=True), errors='coerce')"
        summary_note = f"Converted '{col}' to numeric ({affected_rows:,} non-null values)."

    elif op_name == "impute_nulls":
        col = _require_col()
        strategy = str(p.get("strategy") or "median").lower()
        miss_mask = work[col].isna()
        affected_rows = int(miss_mask.sum())
        if strategy == "drop_rows":
            work = work[~miss_mask].reset_index(drop=True)
            pandas_code = f"df = df.dropna(subset=[{col!r}]).reset_index(drop=True)"
            summary_note = f"Dropped {affected_rows:,} row(s) with missing '{col}'."
        else:
            if strategy == "median":
                fill_val = pd.to_numeric(work[col], errors="coerce").median()
                pandas_code = f"df[{col!r}] = df[{col!r}].fillna(df[{col!r}].median())"
            elif strategy == "mean":
                fill_val = pd.to_numeric(work[col], errors="coerce").mean()
                pandas_code = f"df[{col!r}] = df[{col!r}].fillna(df[{col!r}].mean())"
            elif strategy == "mode":
                modes = work[col].dropna().mode()
                fill_val = modes.iloc[0] if not modes.empty else ""
                pandas_code = f"df[{col!r}] = df[{col!r}].fillna(df[{col!r}].mode().iloc[0])"
            elif strategy == "constant":
                fill_val = p.get("value", 0)
                pandas_code = f"df[{col!r}] = df[{col!r}].fillna({fill_val!r})"
            else:
                raise ValueError(f"Unsupported impute strategy: {strategy!r}")
            for idx in work.index[miss_mask][:MAX_PREVIEW_DIFF_ROWS]:
                sample_diff.append({"row_index": int(idx), "column": col, "before": None, "after": _json_safe(fill_val)})
            work[col] = work[col].fillna(fill_val)
            summary_note = f"Filled {affected_rows:,} missing value(s) in '{col}' using {strategy} ({_json_safe(fill_val)})."

    elif op_name == "cap_outliers_iqr":
        col = _require_col()
        factor = float(p.get("factor") or 1.5)
        num = pd.to_numeric(work[col], errors="coerce")
        q1 = float(num.quantile(0.25))
        q3 = float(num.quantile(0.75))
        iqr = q3 - q1
        low_f = q1 - factor * iqr
        high_f = q3 + factor * iqr
        out_mask = (num < low_f) | (num > high_f)
        affected_rows = int(out_mask.fillna(False).sum())
        clipped = num.clip(lower=low_f, upper=high_f)
        for idx in work.index[out_mask.fillna(False)][:MAX_PREVIEW_DIFF_ROWS]:
            sample_diff.append(
                {"row_index": int(idx), "column": col, "before": _json_safe(num.loc[idx]), "after": _json_safe(clipped.loc[idx])}
            )
        work[col] = clipped
        pandas_code = (
            f"q1, q3 = df[{col!r}].quantile([0.25, 0.75]); iqr = q3 - q1\n"
            f"df[{col!r}] = df[{col!r}].clip(lower=q1 - {factor}*iqr, upper=q3 + {factor}*iqr)"
        )
        summary_note = f"Capped {affected_rows:,} outlier(s) in '{col}' to [{low_f:.2f}, {high_f:.2f}]."

    elif op_name in {"drop_invalid_range", "cap_range"}:
        col = _require_col()
        min_v = float(p["min_val"]) if p.get("min_val") is not None else None
        max_v = float(p["max_val"]) if p.get("max_val") is not None else None
        if min_v is None and max_v is None:
            raise ValueError(f"{op_name} requires min_val and/or max_val.")
        num = pd.to_numeric(work[col], errors="coerce")
        bad = pd.Series(False, index=work.index)
        conds: list[str] = []
        if min_v is not None:
            bad = bad | (num < min_v)
            conds.append(f"(s < {min_v:g})")
        if max_v is not None:
            bad = bad | (num > max_v)
            conds.append(f"(s > {max_v:g})")
        bad = bad.fillna(False)
        affected_rows = int(bad.sum())
        if op_name == "drop_invalid_range":
            for idx in work.index[bad][:MAX_PREVIEW_DIFF_ROWS]:
                sample_diff.append(
                    {"row_index": int(idx), "column": col, "before": _json_safe(work.loc[idx, col]), "after": "(dropped)"}
                )
            work = work[~bad].reset_index(drop=True)
            pandas_code = f"s = pd.to_numeric(df[{col!r}], errors='coerce')\ndf = df[~({' | '.join(conds)})].reset_index(drop=True)"
            summary_note = f"Dropped {affected_rows:,} row(s) where '{col}' fell outside valid bounds."
        else:
            clipped = num.clip(lower=min_v, upper=max_v)
            for idx in work.index[bad][:MAX_PREVIEW_DIFF_ROWS]:
                sample_diff.append(
                    {"row_index": int(idx), "column": col, "before": _json_safe(num.loc[idx]), "after": _json_safe(clipped.loc[idx])}
                )
            work[col] = clipped
            pandas_code = f"df[{col!r}] = pd.to_numeric(df[{col!r}], errors='coerce').clip(lower={min_v!r}, upper={max_v!r})"
            summary_note = f"Clipped {affected_rows:,} value(s) in '{col}' to valid bounds."

    elif op_name == "cast_column":
        col = _require_col()
        dtype = str(p.get("dtype") or "numeric").lower()
        orig_s = work[col]
        if dtype == "numeric":
            work[col] = pd.to_numeric(orig_s, errors="coerce")
            pandas_code = f"df[{col!r}] = pd.to_numeric(df[{col!r}], errors='coerce')"
        elif dtype == "int":
            work[col] = pd.to_numeric(orig_s, errors="coerce").round().astype("Int64")
            pandas_code = f"df[{col!r}] = pd.to_numeric(df[{col!r}], errors='coerce').round().astype('Int64')"
        elif dtype == "string":
            work[col] = orig_s.astype("string")
            pandas_code = f"df[{col!r}] = df[{col!r}].astype('string')"
        elif dtype == "datetime":
            work[col] = pd.to_datetime(orig_s, errors="coerce")
            pandas_code = f"df[{col!r}] = pd.to_datetime(df[{col!r}], errors='coerce')"
        else:
            raise ValueError(f"Unsupported cast dtype: {dtype!r}")
        affected_rows = int(orig_s.notna().sum())
        summary_note = f"Cast column '{col}' to {dtype}."

    return work, {
        "op": op_name,
        "column": column,
        "affected_rows": affected_rows,
        "total_rows_before": before_rows,
        "total_rows_after": int(len(work)),
        "cols_before": before_cols,
        "cols_after": int(len(work.columns)),
        "sample_diff": sample_diff,
        "pandas_code": pandas_code,
        "summary_note": summary_note,
    }


def _audit_local_file(local_path: str) -> dict[str, Any]:
    df, _, _ = _load_cleanable_dataframe(local_path)
    return audit_dataset_traps(df)


def _preview_local_file(local_path: str, op: str, column: str | None, params: dict[str, Any] | None) -> dict[str, Any]:
    df, _, _ = _load_cleanable_dataframe(local_path)
    _, meta = apply_cleaning_operation(df, op, column=column, params=params)
    return meta


def _apply_local_file(
    local_path: str,
    op: str,
    column: str | None,
    params: dict[str, Any] | None,
    existing_recipe: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    df, suffix, delimiter = _load_cleanable_dataframe(local_path)
    updated_df, meta = apply_cleaning_operation(df, op, column=column, params=params)

    parent_dir = str(Path(local_path).parent)
    fd, temp_out = tempfile.mkstemp(dir=parent_dir, suffix=suffix)
    os.close(fd)
    try:
        _write_dataframe_to_path(updated_df, temp_out, suffix, sep=delimiter)
        os.replace(temp_out, local_path)
        invalidate_excel_sidecar(local_path)
        file_size = int(os.path.getsize(local_path))
    except Exception:
        if os.path.exists(temp_out):
            os.remove(temp_out)
        raise

    if suffix == ".csv":
        ensure_parquet_sidecar(local_path, delimiter=delimiter, max_rows=None)

    missing_values = {str(k): int(v) for k, v in updated_df.isnull().sum().to_dict().items()}
    summary = DatasetAnalyzer._build_summary_from_dataframe(
        updated_df,
        total_rows=int(len(updated_df)),
        missing_values=missing_values,
        detected_delimiter=delimiter if suffix == ".csv" else None,
    )
    recipe = list(existing_recipe or [])
    recipe.append(
        {
            "op": meta["op"],
            "column": meta["column"],
            "summary_note": meta["summary_note"],
            "pandas_code": meta["pandas_code"],
        }
    )
    summary["cleaning_recipe"] = recipe[-MAX_RECIPE_STEPS:]
    return {
        **meta,
        "file_size": file_size,
        "summary": summary,
        "cleaning_recipe": summary["cleaning_recipe"],
    }


async def audit_dataset_traps_async(local_path: str) -> dict[str, Any]:
    return await asyncio.to_thread(_audit_local_file, local_path)


async def preview_cleaning_async(
    local_path: str, op: str, column: str | None = None, params: dict[str, Any] | None = None
) -> dict[str, Any]:
    return await asyncio.to_thread(_preview_local_file, local_path, op, column, params)


async def apply_cleaning_async(
    local_path: str,
    op: str,
    column: str | None = None,
    params: dict[str, Any] | None = None,
    existing_recipe: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    return await asyncio.to_thread(_apply_local_file, local_path, op, column, params, existing_recipe)
