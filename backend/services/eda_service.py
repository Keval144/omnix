"""Async, parallel deep Exploratory Data Analysis (EDA) service.

Computes column profiles, missingness, IQR outliers, skewness, Pearson correlation
heatmap matrices, target distribution, data-quality warnings, and technical
Why / Where / Pros & Cons guidance off the FastAPI event loop.
"""

from __future__ import annotations

import asyncio
import json
import logging
import math
from pathlib import Path
from typing import Any

import pandas as pd

from config import get_settings
from llm.iflow_client import IFlowClient
from services.dataset_analyzer import (
    _detect_csv_delimiter,
    _sanitize_cell_value,
    detect_complexity,
    detect_domain,
    detect_problem_type,
    get_fast_readable_path,
    suggest_target_column,
)
from utils.storage import download_s3_to_tempfile, is_s3_path

logger = logging.getLogger(__name__)

MAX_EDA_ROWS = 50_000
MAX_CORR_COLUMNS = 14


def _safe_float(val: Any, digits: int = 4) -> float | None:
    try:
        f = float(val)
        if math.isnan(f) or math.isinf(f):
            return None
        return round(f, digits)
    except (TypeError, ValueError):
        return None


def _load_eda_dataframe(path: str) -> tuple[pd.DataFrame, str | None, bool]:
    fast_path = get_fast_readable_path(path)
    suffix = Path(fast_path).suffix.lower()
    if suffix == ".csv":
        delimiter = _detect_csv_delimiter(fast_path)
        df = pd.read_csv(fast_path, sep=delimiter, nrows=MAX_EDA_ROWS + 1, low_memory=False)
        truncated = len(df) > MAX_EDA_ROWS
        if truncated:
            df = df.iloc[:MAX_EDA_ROWS].copy()
        return df, delimiter, truncated
    df = pd.read_excel(fast_path, nrows=MAX_EDA_ROWS + 1)
    truncated = len(df) > MAX_EDA_ROWS
    if truncated:
        df = df.iloc[:MAX_EDA_ROWS].copy()
    return df, None, truncated


def _infer_semantic_type(col: str, series: pd.Series, unique_count: int, total_non_null: int) -> str:
    lower = col.strip().lower()
    if lower in {"id", "uuid", "guid", "index", "unnamed: 0"} or lower.endswith("_id") or lower.startswith("id_"):
        return "id"
    if pd.api.types.is_datetime64_any_dtype(series.dtype):
        return "datetime"
    if pd.api.types.is_bool_dtype(series.dtype):
        return "binary"
    if unique_count == 2 and total_non_null > 0:
        return "binary"
    if pd.api.types.is_numeric_dtype(series.dtype):
        if total_non_null >= 50 and pd.api.types.is_integer_dtype(series.dtype):
            if unique_count / max(1, total_non_null) > 0.98 and series.is_monotonic_increasing:
                return "id"
        return "numeric"
    if total_non_null > 0:
        mean_len = series.dropna().astype(str).str.len().mean()
        if pd.notna(mean_len) and mean_len > 60:
            return "text"
    return "categorical"


def _compute_column_profile(col: str, series: pd.Series, total_rows: int) -> dict[str, Any]:
    missing_mask = series.isna()
    if series.dtype == "object" or str(series.dtype) in {"str", "string"}:
        non_null_mask = ~missing_mask
        if non_null_mask.any():
            empty_fast = series.eq("") & non_null_mask
            try:
                ws_only = series.str.isspace().fillna(False) & non_null_mask
                missing_mask = missing_mask | empty_fast | ws_only
            except Exception:
                missing_mask = missing_mask | empty_fast | (series.astype(str).str.strip().eq("") & non_null_mask)

    missing_count = int(missing_mask.sum())
    non_null = series[~missing_mask]
    non_null_count = int(len(non_null))
    unique_count = int(non_null.nunique()) if non_null_count > 0 else 0
    missing_pct = round((missing_count / max(1, total_rows)) * 100, 2)
    cardinality_pct = round((unique_count / max(1, non_null_count)) * 100, 2)
    semantic_type = _infer_semantic_type(col, series, unique_count, non_null_count)

    profile: dict[str, Any] = {
        "name": col,
        "dtype": str(series.dtype),
        "semantic_type": semantic_type,
        "non_null_count": non_null_count,
        "missing_count": missing_count,
        "missing_pct": missing_pct,
        "unique_count": unique_count,
        "cardinality_pct": cardinality_pct,
        "zero_count": None,
        "skewness": None,
        "outlier_count": 0,
        "min": None,
        "q25": None,
        "median": None,
        "mean": None,
        "std": None,
        "q75": None,
        "max": None,
        "top_values": [],
        "recommended_action": "",
    }

    if pd.api.types.is_numeric_dtype(series.dtype) and not pd.api.types.is_bool_dtype(series.dtype) and non_null_count > 0:
        profile["zero_count"] = int((non_null == 0).sum())
        profile["min"] = _safe_float(non_null.min())
        profile["q25"] = _safe_float(non_null.quantile(0.25))
        profile["median"] = _safe_float(non_null.median())
        profile["mean"] = _safe_float(non_null.mean())
        profile["std"] = _safe_float(non_null.std()) if non_null_count > 1 else 0.0
        profile["q75"] = _safe_float(non_null.quantile(0.75))
        profile["max"] = _safe_float(non_null.max())
        if non_null_count >= 3:
            profile["skewness"] = _safe_float(non_null.skew(), 3)
        if profile["q25"] is not None and profile["q75"] is not None:
            iqr = profile["q75"] - profile["q25"]
            if iqr > 0:
                lower = profile["q25"] - 1.5 * iqr
                upper = profile["q75"] + 1.5 * iqr
                profile["outlier_count"] = int(((non_null < lower) | (non_null > upper)).sum())

    if unique_count <= 20 and non_null_count > 0:
        vc = non_null.value_counts(dropna=True).head(5)
        profile["top_values"] = [
            {
                "value": str(_sanitize_cell_value(k)),
                "count": int(v),
                "pct": round((int(v) / max(1, non_null_count)) * 100, 1),
            }
            for k, v in vc.items()
        ]

    # Actionable cleaning recommendation
    actions: list[str] = []
    if semantic_type == "id":
        actions.append("Drop before modeling (ID leakage risk)")
    elif missing_pct >= 60:
        actions.append("Consider dropping (≥60% missing)")
    elif missing_count > 0:
        if semantic_type in {"numeric"}:
            actions.append("Impute with median (robust to outliers)")
        else:
            actions.append("Impute with mode or 'Unknown'")

    if semantic_type == "numeric":
        if profile["skewness"] is not None and abs(profile["skewness"]) >= 1.5:
            actions.append("Log/Yeo-Johnson transform (skewed)")
        if profile["outlier_count"] > max(5, int(non_null_count * 0.02)):
            actions.append("Inspect/cap IQR outliers")
        if not actions:
            actions.append("Scale for linear/KNN models; ready for trees")
    elif semantic_type == "categorical":
        if unique_count > 20:
            actions.append("Target/frequency encode (high cardinality)")
        elif not actions:
            actions.append("One-hot encode")
    elif semantic_type == "binary" and not actions:
        actions.append("Ready (binary feature)")
    elif not actions:
        actions.append("Complete — ready")

    profile["recommended_action"] = " · ".join(actions)
    return profile


def _compute_correlation_block(
    df: pd.DataFrame,
    profiles: list[dict[str, Any]],
    target_column: str | None,
) -> dict[str, Any]:
    numeric_cols = [
        p["name"]
        for p in profiles
        if p["semantic_type"] in {"numeric", "binary"}
        and pd.api.types.is_numeric_dtype(df[p["name"]].dtype)
        and p["unique_count"] > 1
    ]
    if target_column and target_column in df.columns and target_column not in numeric_cols:
        if pd.api.types.is_numeric_dtype(df[target_column].dtype) and df[target_column].nunique() > 1:
            numeric_cols.append(target_column)

    # Prioritize target column and cap to MAX_CORR_COLUMNS for readability.
    if target_column in numeric_cols:
        ordered = [c for c in numeric_cols if c != target_column]
        ordered.append(target_column)
        selected = ordered[-MAX_CORR_COLUMNS:]
    else:
        selected = numeric_cols[:MAX_CORR_COLUMNS]

    if len(selected) < 2:
        return {
            "columns": selected,
            "matrix": [],
            "top_target_correlations": [],
            "multicollinear_pairs": [],
        }

    corr_df = df[selected].corr(method="pearson", numeric_only=True).fillna(0.0)
    matrix = [[round(float(corr_df.iloc[i, j]), 3) for j in range(len(selected))] for i in range(len(selected))]

    top_target: list[dict[str, Any]] = []
    if target_column and target_column in selected:
        pairs = [
            {"column": col, "r": round(float(corr_df.loc[col, target_column]), 3)}
            for col in selected
            if col != target_column
        ]
        pairs.sort(key=lambda item: abs(item["r"]), reverse=True)
        top_target = pairs[:10]

    multicollinear: list[dict[str, Any]] = []
    for i in range(len(selected)):
        for j in range(i + 1, len(selected)):
            col_a, col_b = selected[i], selected[j]
            if col_a == target_column or col_b == target_column:
                continue
            r = round(float(corr_df.iloc[i, j]), 3)
            if abs(r) >= 0.85:
                multicollinear.append({"col_a": col_a, "col_b": col_b, "r": r})
    multicollinear.sort(key=lambda item: abs(item["r"]), reverse=True)

    return {
        "columns": selected,
        "matrix": matrix,
        "top_target_correlations": top_target,
        "multicollinear_pairs": multicollinear[:8],
    }


def _compute_target_distribution(
    df: pd.DataFrame,
    target_column: str | None,
    problem_type: str,
) -> dict[str, Any]:
    if not target_column or target_column not in df.columns:
        return {"column": None, "kind": "unknown", "classes": [], "imbalance_ratio": None}

    series = df[target_column].dropna()
    total = int(len(series))
    if total == 0:
        return {"column": target_column, "kind": "empty", "classes": [], "imbalance_ratio": None}

    n_unique = int(series.nunique())
    if problem_type == "classification" or n_unique <= 12:
        vc = series.value_counts().head(12)
        classes = [
            {
                "label": str(_sanitize_cell_value(k)),
                "count": int(v),
                "pct": round((int(v) / total) * 100, 1),
            }
            for k, v in vc.items()
        ]
        imbalance_ratio = None
        if len(classes) >= 2 and classes[-1]["count"] > 0:
            imbalance_ratio = round(classes[0]["count"] / classes[-1]["count"], 2)
        return {
            "column": target_column,
            "kind": "classification",
            "total": total,
            "unique_count": n_unique,
            "classes": classes,
            "imbalance_ratio": imbalance_ratio,
        }

    return {
        "column": target_column,
        "kind": "regression",
        "total": total,
        "unique_count": n_unique,
        "classes": [],
        "imbalance_ratio": None,
        "min": _safe_float(series.min()),
        "median": _safe_float(series.median()),
        "mean": _safe_float(series.mean()),
        "std": _safe_float(series.std()) if total > 1 else 0.0,
        "max": _safe_float(series.max()),
        "skewness": _safe_float(series.skew(), 3) if total >= 3 else None,
    }


def _build_insights(
    profiles: list[dict[str, Any]],
    correlation: dict[str, Any],
    target_dist: dict[str, Any],
    duplicate_rows: int,
    total_rows: int,
) -> list[dict[str, str]]:
    insights: list[dict[str, str]] = []

    id_cols = [p["name"] for p in profiles if p["semantic_type"] == "id"]
    if id_cols:
        insights.append(
            {
                "severity": "warn",
                "title": f"Potential ID/index column(s): {', '.join(id_cols[:4])}",
                "detail": "Identifier columns inflate overfitting because models memorize row IDs instead of real patterns.",
                "action": "Drop these columns before train/test splitting.",
            }
        )

    if duplicate_rows > 0:
        dup_pct = round((duplicate_rows / max(1, total_rows)) * 100, 2)
        insights.append(
            {
                "severity": "warn" if dup_pct >= 1.0 else "info",
                "title": f"{duplicate_rows:,} duplicate rows ({dup_pct}%)",
                "detail": "Duplicates can leak identical records across train and test splits, artificially boosting scores.",
                "action": "Deduplicate with df.drop_duplicates() before splitting.",
            }
        )

    missing_cols = [p for p in profiles if p["missing_count"] > 0]
    if missing_cols:
        worst = max(missing_cols, key=lambda p: p["missing_pct"])
        insights.append(
            {
                "severity": "warn" if worst["missing_pct"] >= 20 else "info",
                "title": f"{len(missing_cols)} column(s) contain missing values",
                "detail": f"Highest missingness is '{worst['name']}' at {worst['missing_pct']}% ({worst['missing_count']:,} rows).",
                "action": "Use median imputation for skewed numerics, mode/'Unknown' for categoricals, or drop columns ≥60% empty.",
            }
        )
    else:
        insights.append(
            {
                "severity": "ok",
                "title": "Zero missing values detected",
                "detail": "Every cell in the analyzed sample is populated — no imputation required.",
                "action": "Proceed directly to outlier checks, encoding, and baseline modeling.",
            }
        )

    skewed = [p["name"] for p in profiles if p["skewness"] is not None and abs(p["skewness"]) >= 1.5 and p["semantic_type"] == "numeric"]
    if skewed:
        insights.append(
            {
                "severity": "info",
                "title": f"Highly skewed numeric feature(s): {', '.join(skewed[:5])}",
                "detail": "Strong skewness (|skew| ≥ 1.5) hurts linear models, neural nets, and distance-based algorithms.",
                "action": "Apply log1p/Yeo-Johnson transforms or prefer tree-based models (Random Forest, XGBoost).",
            }
        )

    outlier_cols = [p["name"] for p in profiles if p["outlier_count"] > max(10, int(p["non_null_count"] * 0.03)) and p["semantic_type"] == "numeric"]
    if outlier_cols:
        insights.append(
            {
                "severity": "warn",
                "title": f"Notable IQR outliers in: {', '.join(outlier_cols[:5])}",
                "detail": "More than 3% of rows sit outside 1.5×IQR fences (e.g. sensor errors or extreme physiological values).",
                "action": "Verify domain bounds (clip invalid values) or use RobustScaler / tree ensembles.",
            }
        )

    if correlation.get("multicollinear_pairs"):
        top = correlation["multicollinear_pairs"][0]
        insights.append(
            {
                "severity": "warn",
                "title": f"Multicollinearity detected ({top['col_a']} ↔ {top['col_b']}, r={top['r']})",
                "detail": f"{len(correlation['multicollinear_pairs'])} feature pair(s) have |r| ≥ 0.85, which destabilizes linear model coefficients.",
                "action": "Drop one redundant feature, combine them, or use Ridge/ElasticNet/tree models.",
            }
        )

    imb = target_dist.get("imbalance_ratio")
    if imb is not None and imb >= 3.0:
        insights.append(
            {
                "severity": "warn",
                "title": f"Class imbalance ratio {imb}:1 on '{target_dist['column']}'",
                "detail": "Raw accuracy will mislead when one class dominates.",
                "action": "Use stratified splits, class_weight='balanced', and track F1 / PR-AUC / ROC-AUC.",
            }
        )

    return insights


def _build_deterministic_technical_analysis(
    problem_type: str,
    target_column: str | None,
    profiles: list[dict[str, Any]],
    correlation: dict[str, Any],
    total_rows: int,
) -> dict[str, Any]:
    has_missing = any(p["missing_count"] > 0 for p in profiles)
    has_outliers = any(p["outlier_count"] > 0 for p in profiles)
    has_cat = any(p["semantic_type"] == "categorical" for p in profiles)

    decisions = [
        {
            "topic": "Imputation Strategy",
            "choice": "Median (numeric) & Mode (categorical)" if has_missing else "No imputation needed",
            "why": (
                "Median is unaffected by extreme values and preserves central tendency better than mean when distributions are skewed."
                if has_missing
                else "Dataset is 100% complete, avoiding imputation bias."
            ),
            "where": "Inside scikit-learn ColumnTransformer fit ONLY on the training split (prevents data leakage).",
            "pros": ["Fast & deterministic", "Leak-free inside Pipeline", "Robust to outliers"],
            "cons": ["Ignores cross-feature correlations", "Can slightly shrink variance if >20% missing"],
        },
        {
            "topic": "Scaling & Outlier Handling",
            "choice": "RobustScaler" if has_outliers else "StandardScaler (for linear/KNN models)",
            "why": (
                "IQR outliers were detected; RobustScaler centers by median and scales by IQR so extreme values don't compress normal features."
                if has_outliers
                else "Linear, SVM, KNN, and neural models converge faster and weigh features fairly when scaled."
            ),
            "where": "Required for Logistic/Linear/SVM/MLP; optional for Random Forest, XGBoost, and LightGBM.",
            "pros": ["Stabilizes gradient descent", "Preserves feature comparability"],
            "cons": ["Adds a preprocessing artifact to persist at inference", "Less interpretable coefficients unless unscaled"],
        },
    ]
    if has_cat:
        decisions.append(
            {
                "topic": "Categorical Encoding",
                "choice": "OneHotEncoder(handle_unknown='ignore')",
                "why": "Avoids injecting false ordinal ranking between unrelated categories.",
                "where": "Low-to-medium cardinality categorical columns (≤20 unique values).",
                "pros": ["Safe on unseen categories at inference", "Works cleanly with linear & tree models"],
                "cons": ["Sparsity explosion on high-cardinality columns (use Target/Frequency encoding instead)"],
            }
        )

    if problem_type == "regression":
        models = [
            {
                "name": "Ridge / Linear Regression",
                "when_to_use": "Fast interpretable baseline and checking linear relationships.",
                "pros": ["Very fast", "Explainable coefficients", "Low overfitting risk"],
                "cons": ["Misses non-linear interactions", "Sensitive to outliers & multicollinearity"],
            },
            {
                "name": "Random Forest Regressor",
                "when_to_use": "Strong zero-tuning baseline on tabular data with non-linearities.",
                "pros": ["Handles outliers & skewness", "Minimal feature scaling needed", "Built-in feature importances"],
                "cons": ["Cannot extrapolate beyond training target range", "Larger model size"],
            },
            {
                "name": "XGBoost / LightGBM",
                "when_to_use": f"Top accuracy on structured tabular datasets ({total_rows:,} rows).",
                "pros": ["State-of-the-art RMSE/MAE on tabular data", "Handles missing values natively", "Fast training"],
                "cons": ["Needs hyperparameter tuning", "Harder to explain without SHAP"],
            },
        ]
    else:
        models = [
            {
                "name": "Logistic Regression",
                "when_to_use": "Interpretable baseline with calibrated probabilities.",
                "pros": ["Lightning fast", "Direct odds-ratio explanations", "Strong linear baseline"],
                "cons": ["Assumes linear log-odds", "Sensitive to scaling & correlated features"],
            },
            {
                "name": "Random Forest Classifier",
                "when_to_use": "Reliable out-of-the-box nonlinear baseline with minimal tuning.",
                "pros": ["Robust to outliers & skewness", "Works without scaling", "Good feature importance"],
                "cons": ["Higher memory footprint", "Can overfit noisy datasets without depth limits"],
            },
            {
                "name": "Gradient Boosting (XGBoost / LightGBM)",
                "when_to_use": f"Best predictive performance on structured data predicting '{target_column or 'target'}'.",
                "pros": ["Typically highest ROC-AUC / F1", "Handles complex feature interactions", "Built-in regularization"],
                "cons": ["Requires tuning (learning rate, depth)", "Needs SHAP for clear explainability"],
            },
        ]

    top_corr = correlation.get("top_target_correlations", [])
    summary = (
        f"Analyzed {total_rows:,} rows across {len(profiles)} properly parsed columns. "
        + (
            f"Strongest linear signal with '{target_column}' is '{top_corr[0]['column']}' (r={top_corr[0]['r']})."
            if top_corr and target_column
            else "Review the column profiles and correlation heatmap below to prioritize feature engineering."
        )
    )

    return {
        "summary": summary,
        "source": "deterministic",
        "tokens_used": 0,
        "decisions": decisions,
        "models": models,
    }


def _compute_full_eda_from_df(
    df: pd.DataFrame,
    *,
    delimiter: str | None = None,
    truncated: bool = False,
    requested_target: str | None = None,
) -> dict[str, Any]:
    df = df.copy()
    df.columns = [str(c).strip() for c in df.columns]
    total_rows = int(len(df))
    total_cols = int(len(df.columns))

    duplicate_rows = int(df.duplicated().sum()) if total_rows > 0 else 0
    memory_kb = round(float(df.memory_usage(deep=True).sum()) / 1024, 1) if total_rows > 0 else 0.0

    # Never allow an unsplit semicolon string as the target column.
    clean_requested = requested_target.strip() if requested_target else None
    if clean_requested and clean_requested not in df.columns:
        clean_requested = None

    suggested_target, suggested_reason = suggest_target_column(df)
    target_column = clean_requested or suggested_target
    target_reason = (
        f"Selected target column '{clean_requested}' from notebook metadata."
        if clean_requested
        else suggested_reason
    )

    problem_type = detect_problem_type(df)
    if target_column and target_column in df.columns:
        t_series = df[target_column].dropna()
        if pd.api.types.is_numeric_dtype(t_series.dtype) and t_series.nunique() >= 20:
            problem_type = "regression"
        elif t_series.nunique() < 20:
            problem_type = "classification"

    domain = detect_domain(df)
    complexity = detect_complexity(df, total_rows)

    profiles = [_compute_column_profile(col, df[col], total_rows) for col in df.columns]
    total_missing = sum(p["missing_count"] for p in profiles)
    total_cells = max(1, total_rows * max(1, total_cols))
    completeness_pct = round(max(0.0, min(100.0, ((total_cells - total_missing) / total_cells) * 100)), 2)

    correlation = _compute_correlation_block(df, profiles, target_column)
    target_distribution = _compute_target_distribution(df, target_column, problem_type)
    insights = _build_insights(profiles, correlation, target_distribution, duplicate_rows, total_rows)
    technical_analysis = _build_deterministic_technical_analysis(
        problem_type, target_column, profiles, correlation, total_rows
    )

    head_df = df.head(10)
    sample_rows = [
        {str(k): _sanitize_cell_value(v) for k, v in row.items()}
        for row in head_df.to_dict(orient="records")
    ]

    return {
        "rows": total_rows,
        "columns": total_cols,
        "delimiter": delimiter,
        "truncated": truncated,
        "duplicate_rows": duplicate_rows,
        "duplicate_pct": round((duplicate_rows / max(1, total_rows)) * 100, 2),
        "memory_kb": memory_kb,
        "total_missing_cells": total_missing,
        "completeness_pct": completeness_pct,
        "problem_type": problem_type,
        "domain": domain,
        "complexity": complexity,
        "target_column": target_column,
        "target_reason": target_reason,
        "target_distribution": target_distribution,
        "column_profiles": profiles,
        "correlation": correlation,
        "insights": insights,
        "technical_analysis": technical_analysis,
        "sample_rows": sample_rows,
    }


async def _enrich_with_ai_reasoning(eda: dict[str, Any], file_name: str) -> dict[str, Any] | None:
    """Optionally generate a concise, dataset-specific AI technical brief in parallel."""
    settings = get_settings()
    if not settings.iflow_api_key:
        return None

    top_corr = eda.get("correlation", {}).get("top_target_correlations", [])[:5]
    insights_titles = [i["title"] for i in eda.get("insights", [])[:6]]
    col_names = [p["name"] for p in eda.get("column_profiles", [])[:20]]

    prompt = (
        f"Dataset: {file_name}\n"
        f"Rows: {eda['rows']}, Columns ({eda['columns']}): {col_names}\n"
        f"Task: {eda['problem_type']}, Target: {eda['target_column']}\n"
        f"Completeness: {eda['completeness_pct']}%, Duplicates: {eda['duplicate_rows']}\n"
        f"Top target correlations: {top_corr}\n"
        f"Key findings: {insights_titles}\n\n"
        "Return ONLY valid JSON: "
        '{"summary": "2-3 sharp technical sentences on dataset quality, key predictors, and exact modeling strategy.", '
        '"recommendation": "1 sentence on the single highest-impact feature engineering or validation step."}'
    )
    try:
        raw, usage = await IFlowClient.generate_with_usage_async(
            prompt,
            system_prompt="You are a principal ML engineer writing a crisp executive EDA brief. Return JSON only.",
            temperature=0.2,
            max_tokens=300,
            json_mode=True,
            timeout=10.0,
            max_retries=1,
            model=settings.iflow_chat_model,
        )
        parsed = json.loads(raw.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip())
        if isinstance(parsed, dict) and parsed.get("summary"):
            tokens = int((usage or {}).get("total_tokens") or 0)
            return {
                "summary": str(parsed["summary"]).strip(),
                "recommendation": str(parsed.get("recommendation") or "").strip(),
                "tokens_used": tokens,
            }
    except Exception as exc:
        logger.debug(f"AI EDA enrichment skipped (using deterministic analysis): {exc}")
    return None


def _compute_full_eda_sync(
    path: str,
    requested_target: str | None = None,
) -> dict[str, Any]:
    df, delimiter, truncated = _load_eda_dataframe(path)
    return _compute_full_eda_from_df(
        df,
        delimiter=delimiter,
        truncated=truncated,
        requested_target=requested_target,
    )


async def compute_dataset_eda_async(
    storage_ref: str,
    file_name: str,
    requested_target: str | None = None,
    include_ai: bool = True,
) -> dict[str, Any]:
    """Compute deep EDA asynchronously (and optionally enrich with AI reasoning)."""

    def _run_local() -> dict[str, Any]:
        if is_s3_path(storage_ref):
            suffix = Path(file_name or storage_ref).suffix.lower() or ".csv"
            with download_s3_to_tempfile(storage_ref, suffix=suffix) as temp_path:
                return _compute_full_eda_sync(temp_path, requested_target=requested_target)
        return _compute_full_eda_sync(storage_ref, requested_target=requested_target)

    eda = await asyncio.to_thread(_run_local)

    if include_ai:
        ai_brief = await _enrich_with_ai_reasoning(eda, file_name)
        if ai_brief:
            eda["technical_analysis"]["summary"] = ai_brief["summary"]
            if ai_brief.get("recommendation"):
                eda["technical_analysis"]["recommendation"] = ai_brief["recommendation"]
            eda["technical_analysis"]["source"] = "ai"
            eda["technical_analysis"]["tokens_used"] = ai_brief["tokens_used"]

    return eda
