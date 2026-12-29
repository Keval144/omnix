"""Safe, deterministic ML experiment runner for chat-grounded answers.

Executes structured, pre-vetted checks directly on the project's uploaded dataset
without running untrusted LLM-generated code:
- ``class_balance``: Target distribution, imbalance ratio, and SMOTE guidance.
- ``smote_test``: Stratified train/test comparison with vs. without SMOTE.
- ``model_comparison``: Logistic Regression vs. Random Forest vs. GBDT/XGBoost.
- ``bias_audit``: Subgroup fairness metrics (accuracy, TPR, FPR, parity gaps).

All heavy pandas/scikit-learn work is meant to run off the async event loop via
``run_experiments_async`` (wrapping ``asyncio.to_thread``).
"""

from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
import csv
import hashlib
import logging
import os
import re
import threading
import time
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from services.dataset_analyzer import get_fast_readable_path
from utils.storage import download_s3_to_tempfile, is_s3_path, resolve_storage_path

logger = logging.getLogger(__name__)

MAX_EXPERIMENT_ROWS = 15_000
MAX_GROUP_COLS = 3
MAX_GROUPS_PER_COL = 6
EXPERIMENT_CACHE_TTL_SECONDS = 300.0
EXPERIMENT_CACHE_MAX_ENTRIES = 64

_CACHE_LOCK = threading.Lock()
_EXPERIMENT_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}


def _cache_get(key: str) -> dict[str, Any] | None:
    now = time.monotonic()
    with _CACHE_LOCK:
        entry = _EXPERIMENT_CACHE.get(key)
        if not entry:
            return None
        expires_at, payload = entry
        if now >= expires_at:
            _EXPERIMENT_CACHE.pop(key, None)
            return None
        return payload


def _cache_set(key: str, payload: dict[str, Any]) -> None:
    now = time.monotonic()
    with _CACHE_LOCK:
        if len(_EXPERIMENT_CACHE) >= EXPERIMENT_CACHE_MAX_ENTRIES:
            oldest_key = min(_EXPERIMENT_CACHE, key=lambda k: _EXPERIMENT_CACHE[k][0])
            _EXPERIMENT_CACHE.pop(oldest_key, None)
        _EXPERIMENT_CACHE[key] = (now + EXPERIMENT_CACHE_TTL_SECONDS, payload)


def clear_experiment_cache() -> None:
    with _CACHE_LOCK:
        _EXPERIMENT_CACHE.clear()


def _make_experiment_cache_key(
    file_path: str,
    experiments: list[str],
    summary: dict[str, Any] | None,
    prompt: str | None,
) -> str:
    mtime = ""
    if file_path and not is_s3_path(file_path):
        try:
            st = os.stat(file_path)
            mtime = f"{st.st_mtime_ns}:{st.st_size}"
        except OSError:
            mtime = ""
    target_hint = ""
    if summary and isinstance(summary.get("target_column"), str):
        target_hint = summary["target_column"].strip().lower()
    raw = f"{file_path}|{mtime}|{target_hint}|{','.join(sorted(set(experiments)))}"
    if prompt and not target_hint:
        raw += f"|{hashlib.sha1(prompt.strip().lower().encode('utf-8')).hexdigest()[:8]}"
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()

_COMMON_TARGET_NAMES = (
    "target",
    "label",
    "class",
    "outcome",
    "y",
    "cardio",
    "churn",
    "survived",
    "default",
    "fraud",
    "diagnosis",
    "disease",
    "diabetes",
    "heart_disease",
    "approved",
    "clicked",
    "response",
)

_SENSITIVE_COL_PATTERNS = (
    "gender",
    "sex",
    "race",
    "ethnic",
    "age",
    "group",
    "region",
    "country",
    "marital",
    "education",
    "income",
    "religion",
)

_ID_COL_PATTERNS = re.compile(r"^(id|index|unnamed:\s*\d+|row_id|record_id|patient_id|user_id)$", re.I)

_EXPERIMENT_PATTERNS: dict[str, tuple[str, ...]] = {
    "class_balance": (
        r"\bimbalanc",
        r"\bclass\s*(?:balance|distribution|ratio|count)",
        r"\bsmote\b",
        r"\boversampl",
        r"\bundersampl",
    ),
    "smote_test": (
        r"\bsmote\b",
        r"\boversampl",
        r"\bneed\s+(?:smote|balancing|resampling)\b",
        r"\btest\s+(?:smote|balancing|resampling)\b",
    ),
    "model_comparison": (
        r"\bxgb(?:oost)?\b",
        r"\blightgbm\b",
        r"\blgbm\b",
        r"\bcatboost\b",
        r"\brandom\s*forest\b",
        r"\blogistic\s*regression\b",
        r"\bwhy\s+(?:are|aren't|not|didn't)\s+(?:we\s+)?(?:us(?:e|ing))",
        r"\bcompare\s+models?\b",
        r"\bwhich\s+model\b",
        r"\bbetter\s+model\b",
        r"\bbest\s+model\b",
        r"\bbetter\s+result",
    ),
    "bias_audit": (
        r"\bbias(?:ed)?\b",
        r"\bfair(?:ness)?\b",
        r"\bdiscriminat",
        r"\bdemographic\s*parity\b",
        r"\bunderrepresent",
        r"\bsubgroups?\b",
    ),
}


def detect_requested_experiments(prompt: str) -> list[str]:
    """Detect which deterministic dataset experiments a user message asks for."""
    if not prompt or not prompt.strip():
        return []

    lowered = prompt.lower()
    detected: list[str] = []
    for name, patterns in _EXPERIMENT_PATTERNS.items():
        if any(re.search(pat, lowered) for pat in patterns):
            detected.append(name)

    # Asking about SMOTE always benefits from showing class balance first.
    if "smote_test" in detected and "class_balance" not in detected:
        detected.insert(0, "class_balance")
    # Asking about bias also benefits from knowing the target class balance.
    if "bias_audit" in detected and "class_balance" not in detected:
        detected.insert(0, "class_balance")

    return detected


def _sniff_csv_delimiter(file_path: str) -> str:
    try:
        with open(file_path, "r", encoding="utf-8", errors="replace") as fh:
            sample = fh.read(8192)
        if not sample:
            return ","
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
        return dialect.delimiter
    except Exception:
        return ","


def _load_dataframe(file_path: str, file_type: str | None = None) -> pd.DataFrame:
    ext = (file_type or Path(file_path).suffix).lower().lstrip(".")
    if ext in {"xlsx", "xls"}:
        return pd.read_excel(file_path)
    if ext != "csv":
        raise ValueError(
            f"Tabular experiment runner only supports CSV/Excel datasets (got '.{ext}'). "
            "Use the generated PyTorch notebook / Colab GPU export for multimodal datasets."
        )
    delimiter = _sniff_csv_delimiter(file_path)
    return pd.read_csv(file_path, sep=delimiter, low_memory=False)


def infer_target_column(
    df: pd.DataFrame,
    summary: dict[str, Any] | None = None,
    prompt: str | None = None,
) -> str | None:
    """Best-effort target column resolution from prompt, dataset summary, or column names."""
    columns = [str(c) for c in df.columns]
    if not columns:
        return None
    col_map = {c.lower().strip(): c for c in columns}

    # 1. Explicit target hint stored in summary
    if summary:
        for key in ("target_column", "target", "label_column"):
            val = summary.get(key)
            if isinstance(val, str) and val.lower().strip() in col_map:
                return col_map[val.lower().strip()]

    # 2. Exact match to common ML target names
    for candidate in _COMMON_TARGET_NAMES:
        if candidate in col_map:
            return col_map[candidate]

    # 3. Column explicitly mentioned alongside "target"/"predict" in the prompt
    if prompt:
        lowered_prompt = prompt.lower()
        for col_lower, col_orig in col_map.items():
            if len(col_lower) >= 3 and re.search(rf"\b{re.escape(col_lower)}\b", lowered_prompt):
                if any(w in lowered_prompt for w in ("predict", "target", "label", "classify")):
                    return col_orig

    # 4. Fallback to the last non-ID column if it looks categorical/discrete
    for col in reversed(columns):
        if not _ID_COL_PATTERNS.match(col.strip()):
            return col
    return columns[-1]


def _is_classification_target(y: pd.Series) -> bool:
    clean = y.dropna()
    if clean.empty:
        return False
    n_unique = clean.nunique()
    if pd.api.types.is_bool_dtype(clean) or pd.api.types.is_object_dtype(clean) or isinstance(clean.dtype, pd.CategoricalDtype):
        return 2 <= n_unique <= 20
    if pd.api.types.is_integer_dtype(clean):
        return 2 <= n_unique <= 20
    # Float column that actually only holds 0.0 / 1.0 etc.
    if n_unique <= 10 and np.allclose(clean.values, np.round(clean.values)):
        return n_unique >= 2
    return False


def _prepare_features(
    df: pd.DataFrame,
    target_col: str,
    max_rows: int = MAX_EXPERIMENT_ROWS,
) -> tuple[pd.DataFrame, np.ndarray, list[str], dict[int, str], bool]:
    """Clean, sample, and encode X/y for fast tabular experiments.

    Returns (X_raw_df, y_encoded, dropped_cols, label_map, was_sampled).
    """
    from sklearn.model_selection import train_test_split

    work = df.dropna(subset=[target_col]).reset_index(drop=True)
    was_sampled = False

    if len(work) > max_rows:
        was_sampled = True
        y_tmp = work[target_col]
        if _is_classification_target(y_tmp):
            class_counts = y_tmp.value_counts()
            if (class_counts >= 2).all():
                idx_sample, _ = train_test_split(
                    np.arange(len(work)),
                    train_size=max_rows,
                    stratify=y_tmp.to_numpy(),
                    random_state=42,
                )
                work = work.iloc[np.sort(idx_sample)].reset_index(drop=True)
            else:
                work = work.sample(n=max_rows, random_state=42).reset_index(drop=True)
        else:
            work = work.sample(n=max_rows, random_state=42).reset_index(drop=True)

    raw_y = work[target_col]
    unique_labels = sorted(raw_y.dropna().unique().tolist(), key=lambda v: str(v))
    label_to_int = {lbl: idx for idx, lbl in enumerate(unique_labels)}
    int_to_label = {idx: str(lbl) for lbl, idx in label_to_int.items()}
    y = raw_y.map(label_to_int).to_numpy(dtype=np.int64)

    dropped_cols: list[str] = [target_col]
    feature_cols: list[str] = []
    for col in work.columns:
        if col == target_col:
            continue
        col_str = str(col).strip()
        if _ID_COL_PATTERNS.match(col_str):
            dropped_cols.append(col)
            continue
        # Drop pure high-cardinality identifier columns (e.g., unique strings)
        if not pd.api.types.is_numeric_dtype(work[col]) and work[col].nunique(dropna=True) > min(100, int(len(work) * 0.5)):
            dropped_cols.append(col)
            continue
        feature_cols.append(col)

    X_raw = work[feature_cols].copy()
    return X_raw, y, dropped_cols, int_to_label, was_sampled


def _encode_numeric_matrix(X_raw: pd.DataFrame) -> np.ndarray:
    """Convert mixed tabular DataFrame to a finite float64 matrix."""
    encoded = pd.DataFrame(index=X_raw.index)
    for col in X_raw.columns:
        series = X_raw[col]
        if pd.api.types.is_bool_dtype(series):
            encoded[col] = series.astype(float)
        elif pd.api.types.is_numeric_dtype(series):
            num = pd.to_numeric(series, errors="coerce")
            median = num.median()
            encoded[col] = num.fillna(0.0 if pd.isna(median) else float(median))
        else:
            mode = series.mode(dropna=True)
            fill_val = mode.iloc[0] if not mode.empty else "__missing__"
            filled = series.fillna(fill_val).astype(str)
            encoded[col] = pd.Categorical(filled).codes.astype(float)
    return encoded.to_numpy(dtype=np.float64, copy=True)


def _get_gbdt_classifier(random_state: int = 42) -> tuple[Any, str]:
    """Return XGBoost if installed, otherwise scikit-learn HistGradientBoostingClassifier."""
    try:
        from xgboost import XGBClassifier

        return (
            XGBClassifier(
                n_estimators=150,
                max_depth=5,
                learning_rate=0.08,
                random_state=random_state,
                eval_metric="logloss",
                n_jobs=1,
            ),
            "XGBoost",
        )
    except ImportError:
        from sklearn.ensemble import HistGradientBoostingClassifier

        return (
            HistGradientBoostingClassifier(
                max_iter=150,
                max_depth=6,
                learning_rate=0.08,
                random_state=random_state,
            ),
            "HistGradientBoosting (XGBoost-equivalent; xgboost not installed)",
        )


def _apply_smote(
    X_train: np.ndarray,
    y_train: np.ndarray,
    random_state: int = 42,
) -> tuple[np.ndarray, np.ndarray, str]:
    """Apply SMOTE using imblearn if installed, else pure-numpy k-NN interpolation."""
    try:
        from imblearn.over_sampling import SMOTE

        sm = SMOTE(random_state=random_state)
        X_res, y_res = sm.fit_resample(X_train, y_train)
        return np.asarray(X_res), np.asarray(y_res), "imblearn.SMOTE"
    except ImportError:
        pass

    from sklearn.neighbors import NearestNeighbors

    rng = np.random.default_rng(random_state)
    classes, counts = np.unique(y_train, return_counts=True)
    max_count = int(counts.max())

    X_parts = [X_train]
    y_parts = [y_train]

    for cls, count in zip(classes, counts):
        n_needed = max_count - int(count)
        if n_needed <= 0 or count < 2:
            continue
        X_cls = X_train[y_train == cls]
        k = min(5, len(X_cls) - 1)
        nn = NearestNeighbors(n_neighbors=k + 1)
        nn.fit(X_cls)
        _, neighbors = nn.kneighbors(X_cls)

        base_idx = rng.integers(0, len(X_cls), size=n_needed)
        nbr_choice = rng.integers(1, k + 1, size=n_needed)
        nbr_idx = neighbors[base_idx, nbr_choice]
        lam = rng.random(size=(n_needed, 1))
        synth = X_cls[base_idx] + lam * (X_cls[nbr_idx] - X_cls[base_idx])
        X_parts.append(synth)
        y_parts.append(np.full(n_needed, cls, dtype=y_train.dtype))

    return np.vstack(X_parts), np.concatenate(y_parts), "numpy-SMOTE (k-NN interpolation)"


def _compute_metrics(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    y_proba: np.ndarray | None,
    n_classes: int,
) -> dict[str, float | None]:
    from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, roc_auc_score

    avg = "binary" if n_classes == 2 else "weighted"
    metrics: dict[str, float | None] = {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "precision": round(float(precision_score(y_true, y_pred, average=avg, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, y_pred, average=avg, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, y_pred, average=avg, zero_division=0)), 4),
        "roc_auc": None,
    }
    if y_proba is not None:
        try:
            if n_classes == 2:
                metrics["roc_auc"] = round(float(roc_auc_score(y_true, y_proba[:, 1])), 4)
            else:
                metrics["roc_auc"] = round(
                    float(roc_auc_score(y_true, y_proba, multi_class="ovr", average="weighted")),
                    4,
                )
        except Exception:
            pass
    return metrics


def _run_class_balance(df: pd.DataFrame, target_col: str) -> dict[str, Any]:
    counts = df[target_col].value_counts(dropna=False)
    total = int(counts.sum())
    distribution = {
        str(k): {"count": int(v), "pct": round((int(v) / total) * 100, 2) if total else 0.0}
        for k, v in counts.items()
    }
    non_null_counts = df[target_col].value_counts(dropna=True)
    if len(non_null_counts) >= 2:
        majority = int(non_null_counts.max())
        minority = int(non_null_counts.min())
        ratio = round(majority / minority, 2) if minority > 0 else float("inf")
        minority_pct = round((minority / int(non_null_counts.sum())) * 100, 2)
    else:
        ratio = 1.0
        minority_pct = 100.0

    if ratio < 1.5:
        severity = "balanced"
        recommendation = "Dataset is well balanced — SMOTE is generally NOT needed."
    elif ratio < 3.0:
        severity = "mild_imbalance"
        recommendation = "Mild imbalance — tree models usually handle this well; test SMOTE or class weights to confirm."
    elif ratio < 10.0:
        severity = "moderate_imbalance"
        recommendation = "Moderate imbalance — compare class weights / scale_pos_weight against SMOTE on CV."
    else:
        severity = "severe_imbalance"
        recommendation = "Severe imbalance — use stratified CV, PR-AUC/F1/Recall, class weights, or SMOTE."

    return {
        "experiment": "class_balance",
        "target_column": target_col,
        "total_rows": total,
        "distribution": distribution,
        "imbalance_ratio": ratio,
        "minority_pct": minority_pct,
        "severity": severity,
        "recommendation": recommendation,
    }


def _get_rf_n_jobs() -> int:
    raw = os.getenv("EXPERIMENT_RF_N_JOBS", "").strip()
    if raw:
        try:
            val = int(raw)
            if val != 0:
                return val
        except ValueError:
            pass
    return max(1, min(4, os.cpu_count() or 1))


def _run_smote_test(
    X_train: np.ndarray,
    X_test: np.ndarray,
    y_train: np.ndarray,
    y_test: np.ndarray,
    n_classes: int,
    base_metrics: dict[str, float | None] | None = None,
    base_engine_name: str | None = None,
) -> dict[str, Any]:
    if base_metrics is not None and base_engine_name is not None:
        metrics_without = base_metrics
        engine_name = base_engine_name
    else:
        clf_base, engine_name = _get_gbdt_classifier(random_state=42)
        clf_base.fit(X_train, y_train)
        pred_base = clf_base.predict(X_test)
        proba_base = clf_base.predict_proba(X_test) if hasattr(clf_base, "predict_proba") else None
        metrics_without = _compute_metrics(y_test, pred_base, proba_base, n_classes)

    X_train_sm, y_train_sm, smote_impl = _apply_smote(X_train, y_train, random_state=42)
    clf_sm, _ = _get_gbdt_classifier(random_state=42)
    clf_sm.fit(X_train_sm, y_train_sm)
    pred_sm = clf_sm.predict(X_test)
    proba_sm = clf_sm.predict_proba(X_test) if hasattr(clf_sm, "predict_proba") else None
    metrics_with = _compute_metrics(y_test, pred_sm, proba_sm, n_classes)

    f1_delta = round((metrics_with["f1"] or 0.0) - (metrics_without["f1"] or 0.0), 4)
    recall_delta = round((metrics_with["recall"] or 0.0) - (metrics_without["recall"] or 0.0), 4)
    auc_delta = (
        round(metrics_with["roc_auc"] - metrics_without["roc_auc"], 4)
        if metrics_with["roc_auc"] is not None and metrics_without["roc_auc"] is not None
        else None
    )

    helped = (f1_delta > 0.005) or (auc_delta is not None and auc_delta > 0.005)
    verdict = (
        "SMOTE improved test performance slightly/meaningfully."
        if helped
        else "SMOTE did NOT meaningfully improve test performance (keeping the original distribution is cleaner and avoids synthetic noise)."
    )

    return {
        "experiment": "smote_test",
        "model_used": engine_name,
        "smote_implementation": smote_impl,
        "train_rows_before": int(len(y_train)),
        "train_rows_after": int(len(y_train_sm)),
        "test_rows": int(len(y_test)),
        "without_smote": metrics_without,
        "with_smote": metrics_with,
        "delta_with_minus_without": {
            "f1": f1_delta,
            "recall": recall_delta,
            "roc_auc": auc_delta,
        },
        "smote_helped": helped,
        "verdict": verdict,
    }


def _run_model_comparison(
    X_train: np.ndarray,
    X_test: np.ndarray,
    y_train: np.ndarray,
    y_test: np.ndarray,
    n_classes: int,
    gbdt_result: dict[str, Any] | None = None,
) -> dict[str, Any]:
    from sklearn.ensemble import RandomForestClassifier
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    candidates: list[tuple[str, Any]] = [
        ("Logistic Regression", make_pipeline(StandardScaler(), LogisticRegression(max_iter=500, random_state=42))),
        (
            "Random Forest",
            RandomForestClassifier(
                n_estimators=100,
                max_depth=12,
                random_state=42,
                n_jobs=_get_rf_n_jobs(),
            ),
        ),
    ]
    if gbdt_result is None:
        gbdt, gbdt_name = _get_gbdt_classifier(random_state=42)
        candidates.append((gbdt_name, gbdt))

    results: list[dict[str, Any]] = []
    if gbdt_result is not None:
        results.append(dict(gbdt_result))
    for label, estimator in candidates:
        t0 = time.perf_counter()
        estimator.fit(X_train, y_train)
        fit_ms = int((time.perf_counter() - t0) * 1000)
        preds = estimator.predict(X_test)
        proba = estimator.predict_proba(X_test) if hasattr(estimator, "predict_proba") else None
        metrics = _compute_metrics(y_test, preds, proba, n_classes)
        results.append({"model": label, "fit_ms": fit_ms, **metrics})

    results.sort(key=lambda r: (r["roc_auc"] or -1.0, r["f1"] or -1.0), reverse=True)
    best = results[0] if results else None

    return {
        "experiment": "model_comparison",
        "train_rows": int(len(y_train)),
        "test_rows": int(len(y_test)),
        "ranking": results,
        "best_model": best["model"] if best else None,
    }


def _select_audit_columns(X_raw: pd.DataFrame) -> list[str]:
    selected: list[str] = []
    for col in X_raw.columns:
        lower = str(col).lower()
        if any(pat in lower for pat in _SENSITIVE_COL_PATTERNS):
            selected.append(col)
            if len(selected) >= MAX_GROUP_COLS:
                return selected

    if not selected:
        for col in X_raw.columns:
            nunique = X_raw[col].nunique(dropna=True)
            if 2 <= nunique <= MAX_GROUPS_PER_COL:
                selected.append(col)
                if len(selected) >= 2:
                    break
    return selected


def _run_bias_audit(
    X_test_raw: pd.DataFrame,
    y_test: np.ndarray,
    y_pred: np.ndarray,
    n_classes: int,
    engine_name: str,
) -> dict[str, Any]:
    audit_cols = _select_audit_columns(X_test_raw)
    if not audit_cols:
        return {
            "experiment": "bias_audit",
            "model_used": engine_name,
            "groups_analyzed": [],
            "note": "No suitable demographic or low-cardinality grouping columns found to audit.",
        }

    groups_report: list[dict[str, Any]] = []
    for col in audit_cols:
        series = X_test_raw[col]
        if pd.api.types.is_numeric_dtype(series) and series.nunique(dropna=True) > MAX_GROUPS_PER_COL:
            try:
                binned = pd.qcut(series, q=4, duplicates="drop").astype(str)
            except Exception:
                continue
        else:
            binned = series.fillna("missing").astype(str)

        top_values = binned.value_counts().head(MAX_GROUPS_PER_COL).index.tolist()
        subgroup_stats: list[dict[str, Any]] = []
        pos_rates: list[float] = []
        tprs: list[float] = []

        for val in top_values:
            mask = (binned == val).to_numpy()
            count = int(mask.sum())
            if count < 10:
                continue
            yt = y_test[mask]
            yp = y_pred[mask]
            acc = round(float(np.mean(yt == yp)), 4)
            stat: dict[str, Any] = {
                "group": str(val),
                "count": count,
                "share_pct": round((count / len(y_test)) * 100, 2),
                "accuracy": acc,
            }
            if n_classes == 2:
                pos_rate = float(np.mean(yp == 1))
                actual_pos = yt == 1
                actual_neg = yt == 0
                tpr = float(np.mean(yp[actual_pos] == 1)) if np.any(actual_pos) else None
                fpr = float(np.mean(yp[actual_neg] == 1)) if np.any(actual_neg) else None
                stat["positive_pred_rate"] = round(pos_rate, 4)
                stat["tpr_recall"] = round(tpr, 4) if tpr is not None else None
                stat["fpr"] = round(fpr, 4) if fpr is not None else None
                pos_rates.append(pos_rate)
                if tpr is not None:
                    tprs.append(tpr)
            subgroup_stats.append(stat)

        if not subgroup_stats:
            continue

        dp_gap = round(max(pos_rates) - min(pos_rates), 4) if len(pos_rates) >= 2 else None
        eo_gap = round(max(tprs) - min(tprs), 4) if len(tprs) >= 2 else None
        flag = (
            "notable_disparity"
            if (dp_gap is not None and dp_gap > 0.15) or (eo_gap is not None and eo_gap > 0.10)
            else "low_disparity"
        )
        groups_report.append(
            {
                "column": str(col),
                "demographic_parity_gap": dp_gap,
                "equal_opportunity_tpr_gap": eo_gap,
                "assessment": flag,
                "subgroups": subgroup_stats,
            }
        )

    return {
        "experiment": "bias_audit",
        "model_used": engine_name,
        "groups_analyzed": groups_report,
    }


def run_experiments_on_dataframe(
    df: pd.DataFrame,
    experiments: list[str],
    summary: dict[str, Any] | None = None,
    prompt: str | None = None,
) -> dict[str, Any]:
    """Execute requested experiments synchronously on a pandas DataFrame."""
    from sklearn.model_selection import train_test_split

    started = time.perf_counter()
    target_col = infer_target_column(df, summary=summary, prompt=prompt)
    if not target_col or target_col not in df.columns:
        return {"error": "Could not identify a target column for experiments.", "results": []}

    results: list[dict[str, Any]] = []
    if "class_balance" in experiments:
        results.append(_run_class_balance(df, target_col))

    needs_model = any(e in experiments for e in ("smote_test", "model_comparison", "bias_audit"))
    if not needs_model:
        return {
            "target_column": target_col,
            "total_rows": int(len(df)),
            "sampled": False,
            "duration_ms": int((time.perf_counter() - started) * 1000),
            "results": results,
        }

    if not _is_classification_target(df[target_col]):
        results.append(
            {
                "experiment": "note",
                "message": (
                    f"Target '{target_col}' appears continuous (regression), not categorical. "
                    "Classification checks (SMOTE/XGBoost classifier/binary fairness) were skipped."
                ),
            }
        )
        return {
            "target_column": target_col,
            "total_rows": int(len(df)),
            "sampled": False,
            "duration_ms": int((time.perf_counter() - started) * 1000),
            "results": results,
        }

    X_raw, y, dropped_cols, label_map, was_sampled = _prepare_features(df, target_col)
    n_classes = len(np.unique(y))
    if len(y) < 30 or n_classes < 2 or X_raw.shape[1] == 0:
        results.append(
            {
                "experiment": "note",
                "message": "Dataset is too small or lacks usable feature columns for train/test modeling.",
            }
        )
        return {
            "target_column": target_col,
            "total_rows": int(len(df)),
            "sampled": was_sampled,
            "duration_ms": int((time.perf_counter() - started) * 1000),
            "results": results,
        }

    X_mat = _encode_numeric_matrix(X_raw)
    indices = np.arange(len(y))
    idx_train, idx_test, y_train, y_test = train_test_split(
        indices, y, test_size=0.2, random_state=42, stratify=y
    )
    X_train, X_test = X_mat[idx_train], X_mat[idx_test]

    # Fit GBDT at most ONCE and share its predictions/metrics across smote_test,
    # model_comparison, and bias_audit instead of training the same model up to 3x.
    ordered_results: dict[str, dict[str, Any]] = {}
    want_smote = "smote_test" in experiments
    want_compare = "model_comparison" in experiments
    want_bias = "bias_audit" in experiments

    shared_gbdt_preds: np.ndarray | None = None
    shared_gbdt_engine: str | None = None
    shared_gbdt_metrics: dict[str, float | None] | None = None
    shared_gbdt_entry: dict[str, Any] | None = None

    def _fit_shared_gbdt() -> None:
        nonlocal shared_gbdt_preds, shared_gbdt_engine, shared_gbdt_metrics, shared_gbdt_entry
        t0 = time.perf_counter()
        clf, eng = _get_gbdt_classifier(random_state=42)
        clf.fit(X_train, y_train)
        fit_ms = int((time.perf_counter() - t0) * 1000)
        preds = clf.predict(X_test)
        proba = clf.predict_proba(X_test) if hasattr(clf, "predict_proba") else None
        metrics = _compute_metrics(y_test, preds, proba, n_classes)
        shared_gbdt_preds = preds
        shared_gbdt_engine = eng
        shared_gbdt_metrics = metrics
        shared_gbdt_entry = {"model": eng, "fit_ms": fit_ms, **metrics}

    if want_smote or want_compare or want_bias:
        _fit_shared_gbdt()

    futures: dict[str, Any] = {}
    task_count = int(want_smote) + int(want_compare)
    if task_count > 1:
        with ThreadPoolExecutor(max_workers=2) as pool:
            if want_smote:
                futures["smote_test"] = pool.submit(
                    _run_smote_test,
                    X_train,
                    X_test,
                    y_train,
                    y_test,
                    n_classes,
                    shared_gbdt_metrics,
                    shared_gbdt_engine,
                )
            if want_compare:
                futures["model_comparison"] = pool.submit(
                    _run_model_comparison,
                    X_train,
                    X_test,
                    y_train,
                    y_test,
                    n_classes,
                    shared_gbdt_entry,
                )
            if want_smote:
                ordered_results["smote_test"] = futures["smote_test"].result()
            if want_compare:
                ordered_results["model_comparison"] = futures["model_comparison"].result()
    else:
        if want_smote:
            ordered_results["smote_test"] = _run_smote_test(
                X_train,
                X_test,
                y_train,
                y_test,
                n_classes,
                shared_gbdt_metrics,
                shared_gbdt_engine,
            )
        if want_compare:
            ordered_results["model_comparison"] = _run_model_comparison(
                X_train,
                X_test,
                y_train,
                y_test,
                n_classes,
                shared_gbdt_entry,
            )

    if want_bias and shared_gbdt_preds is not None and shared_gbdt_engine is not None:
        ordered_results["bias_audit"] = _run_bias_audit(
            X_raw.iloc[idx_test].reset_index(drop=True),
            y_test,
            shared_gbdt_preds,
            n_classes,
            shared_gbdt_engine,
        )

    for key in ("smote_test", "model_comparison", "bias_audit"):
        if key in ordered_results:
            results.append(ordered_results[key])

    return {
        "target_column": target_col,
        "total_rows": int(len(df)),
        "rows_used": int(len(y)),
        "sampled": was_sampled,
        "dropped_columns": dropped_cols,
        "label_map": label_map,
        "duration_ms": int((time.perf_counter() - started) * 1000),
        "results": results,
    }


def _run_experiments_from_path(
    file_path: str,
    file_type: str | None,
    experiments: list[str],
    summary: dict[str, Any] | None,
    prompt: str | None,
    allowed_user_id: str | None = None,
) -> dict[str, Any]:
    if is_s3_path(file_path):
        suffix = f".{(file_type or 'csv').lstrip('.')}"
        with download_s3_to_tempfile(file_path, suffix=suffix) as temp_path:
            df = _load_dataframe(temp_path, file_type=file_type)
    else:
        resolved = resolve_storage_path(file_path, allowed_user_id=allowed_user_id)
        if not os.path.exists(resolved):
            return {"error": "Dataset file is not available on disk.", "results": []}
        fast_path = get_fast_readable_path(resolved)
        df = _load_dataframe(fast_path, file_type="csv" if fast_path.endswith(".csv") else file_type)
    return run_experiments_on_dataframe(df, experiments, summary=summary, prompt=prompt)


async def run_experiments_async(
    file_path: str,
    file_type: str | None,
    experiments: list[str],
    summary: dict[str, Any] | None = None,
    prompt: str | None = None,
    use_cache: bool = True,
    allowed_user_id: str | None = None,
) -> dict[str, Any]:
    """Run dataset experiments safely off the FastAPI async event loop with TTL caching."""
    cache_key = _make_experiment_cache_key(file_path, experiments, summary, prompt) if use_cache else None
    if cache_key:
        cached = _cache_get(cache_key)
        if cached is not None:
            return {**cached, "cache_hit": True, "duration_ms": 0}

    payload = await asyncio.to_thread(
        _run_experiments_from_path,
        file_path,
        file_type,
        experiments,
        summary,
        prompt,
        allowed_user_id,
    )
    if cache_key and not payload.get("error"):
        _cache_set(cache_key, payload)
    return {**payload, "cache_hit": False}


def format_experiments_for_prompt(payload: dict[str, Any]) -> str:
    """Format executed experiment results as a crisp block for the LLM."""
    if not payload or payload.get("error"):
        return ""
    results = payload.get("results") or []
    if not results:
        return ""

    lines = [
        "=== VERIFIED EXECUTED EXPERIMENT RESULTS (RUN ON THE USER'S ACTUAL DATASET) ===",
        f"Target column: {payload.get('target_column')} | Total rows: {payload.get('total_rows')}"
        + (f" | Stratified sample used: {payload.get('rows_used')} rows" if payload.get("sampled") else "")
        + f" | Runtime: {payload.get('duration_ms', 0)} ms",
    ]
    if payload.get("dropped_columns"):
        lines.append(f"Dropped non-feature columns: {', '.join(str(c) for c in payload['dropped_columns'])}")

    for item in results:
        exp = item.get("experiment")
        if exp == "class_balance":
            dist = ", ".join(
                f"class {k}: {v['count']} ({v['pct']}%)" for k, v in (item.get("distribution") or {}).items()
            )
            lines.append(
                f"\n[Class Balance] {dist} | Imbalance ratio: {item.get('imbalance_ratio')}:1 "
                f"| Severity: {item.get('severity')} | {item.get('recommendation')}"
            )
        elif exp == "smote_test":
            wo = item["without_smote"]
            wi = item["with_smote"]
            d = item["delta_with_minus_without"]
            lines.append(
                f"\n[SMOTE Test - {item['model_used']} + {item['smote_implementation']}] "
                f"Train rows: {item['train_rows_before']} -> {item['train_rows_after']} (test: {item['test_rows']})\n"
                f"  WITHOUT SMOTE: acc={wo['accuracy']}, precision={wo['precision']}, recall={wo['recall']}, f1={wo['f1']}, roc_auc={wo['roc_auc']}\n"
                f"  WITH SMOTE:    acc={wi['accuracy']}, precision={wi['precision']}, recall={wi['recall']}, f1={wi['f1']}, roc_auc={wi['roc_auc']}\n"
                f"  Delta (with - without): f1={d['f1']:+.4f}, recall={d['recall']:+.4f}, roc_auc={d['roc_auc'] if d['roc_auc'] is not None else 'N/A'}\n"
                f"  Verdict: {item['verdict']}"
            )
        elif exp == "model_comparison":
            lines.append(f"\n[Model Comparison] (train={item['train_rows']}, test={item['test_rows']})")
            for rank, row in enumerate(item.get("ranking") or [], start=1):
                lines.append(
                    f"  {rank}. {row['model']}: roc_auc={row['roc_auc']}, f1={row['f1']}, "
                    f"recall={row['recall']}, accuracy={row['accuracy']} ({row['fit_ms']} ms)"
                )
        elif exp == "bias_audit":
            lines.append(f"\n[Bias / Subgroup Fairness Audit - {item.get('model_used')}]")
            if item.get("note"):
                lines.append(f"  {item['note']}")
            for grp in item.get("groups_analyzed") or []:
                lines.append(
                    f"  Feature '{grp['column']}': demographic_parity_gap={grp['demographic_parity_gap']}, "
                    f"equal_opportunity_tpr_gap={grp['equal_opportunity_tpr_gap']}, assessment={grp['assessment']}"
                )
                for sg in grp.get("subgroups") or []:
                    extra = ""
                    if "positive_pred_rate" in sg:
                        extra = f", pos_rate={sg['positive_pred_rate']}, tpr={sg['tpr_recall']}, fpr={sg['fpr']}"
                    lines.append(
                        f"    - {sg['group']}: n={sg['count']} ({sg['share_pct']}%), acc={sg['accuracy']}{extra}"
                    )
        elif exp == "note":
            lines.append(f"\n[Note] {item.get('message')}")

    lines.append(
        "\nIMPORTANT: Answer the user DIRECTLY using the real numbers above. "
        "State clear verdicts (does it need SMOTE? which model won? is it biased?). "
        "Do NOT tell the user to run a script themselves to get these numbers. "
        "If HistGradientBoosting was used because xgboost isn't installed, briefly note that transparently."
    )
    return "\n".join(lines)
