"""Array, tensor, Parquet, and JSONL dataset profiler with NN-vs-GBDT advisor."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

try:
    import duckdb
except Exception:  # pragma: no cover - optional dependency
    duckdb = None
import numpy as np


def _recommend_nn_vs_gbdt(
    *,
    num_samples: int,
    num_features: int,
    dtype_summary: dict[str, int],
    is_tensor: bool,
) -> dict[str, Any]:
    """Heuristic recommendation so Omnix suggests neural networks only when justified."""
    reasons: list[str] = []
    if is_tensor and num_features >= 64:
        return {
            "recommendation": "neural_network",
            "confidence": "high",
            "suggested_models": ["PyTorch MLP / ResNet", "1D-CNN / Transformer", "ONNX Export"],
            "reasons": [
                "Multi-dimensional tensor/array input favors representation learning.",
                f"Input shape covers ~{num_features:,} numeric values per sample.",
            ],
        }
    if num_samples >= 50_000 and num_features >= 100:
        reasons.append(f"Large dataset ({num_samples:,} rows × {num_features} features) benefits from mini-batch GPU training.")
        return {
            "recommendation": "neural_network",
            "confidence": "medium",
            "suggested_models": ["FT-Transformer", "PyTorch Residual MLP", "LightGBM (baseline)"],
            "reasons": reasons,
        }
    if num_samples < 5_000:
        reasons.append(f"Small dataset ({num_samples:,} rows) typically generalizes better with tree ensembles than deep networks.")
    else:
        reasons.append(f"Moderate tabular size ({num_samples:,} rows × {num_features} features): benchmark GBDT before deep learning.")
    if any(k.startswith(("float", "int")) for k in dtype_summary):
        reasons.append("Always compare against a fast XGBoost/LightGBM baseline first.")
    return {
        "recommendation": "gbdt_first",
        "confidence": "high" if num_samples < 5_000 else "medium",
        "suggested_models": ["LightGBM", "XGBoost", "PyTorch MLP (secondary experiment)"],
        "reasons": reasons,
    }


def _estimate_float32_vram_mb(element_count: int) -> float:
    if element_count <= 0:
        return 0.0
    # Rough rule of thumb: float32 data + gradients/optimizer overhead (~4x)
    return round((element_count * 4 * 4) / (1024 * 1024), 2)


def _safe_float(val: Any) -> float | None:
    try:
        f = float(val)
        return round(f, 6) if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def _profile_npy_array(name: str, arr: np.ndarray, size_bytes: int) -> tuple[dict[str, Any], dict[str, Any]]:
    shape = [int(s) for s in arr.shape]
    num_samples = shape[0] if shape else 1
    per_sample_features = int(np.prod(shape[1:])) if len(shape) > 1 else 1
    dtype_str = str(arr.dtype)

    nan_count = 0
    inf_count = 0
    min_val = max_val = mean_val = std_val = None
    flags: list[str] = []

    if np.issubdtype(arr.dtype, np.number) and arr.size > 0:
        flat = arr.reshape(-1)
        if flat.size > 1_000_000:
            step = max(1, flat.size // 200_000)
            flat = flat[::step]
        flat_f = flat.astype(np.float64, copy=False)
        nan_count = int(np.isnan(flat_f).sum())
        inf_count = int(np.isinf(flat_f).sum())
        finite = flat_f[np.isfinite(flat_f)]
        if finite.size > 0:
            min_val = _safe_float(finite.min())
            max_val = _safe_float(finite.max())
            mean_val = _safe_float(finite.mean())
            std_val = _safe_float(finite.std())
        if nan_count > 0:
            flags.append("has_nan")
        if inf_count > 0:
            flags.append("has_inf")

    meta = {
        "name": name,
        "shape": shape,
        "dtype": dtype_str,
        "elements": int(arr.size),
        "nan_count": nan_count,
        "inf_count": inf_count,
        "min": min_val,
        "max": max_val,
        "mean": mean_val,
        "std": std_val,
        "estimated_vram_mb": _estimate_float32_vram_mb(int(arr.size)),
    }
    asset = {
        "asset_id": name,
        "name": name,
        "path": name,
        "modality": "array",
        "label": "tensor",
        "size_bytes": size_bytes,
        "flags": flags,
        "metadata": meta,
    }
    return meta, asset


def profile_array_file(path: str | Path, display_name: str | None = None) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Profile .parquet, .jsonl, .npy, .npz, or .h5 files."""
    p = Path(path)
    name = display_name or p.name
    ext = p.suffix.lower()
    size_bytes = p.stat().st_size if p.exists() else 0
    warnings: list[str] = []
    arrays_info: list[dict[str, Any]] = []
    assets: list[dict[str, Any]] = []
    dtype_summary: dict[str, int] = {}
    num_samples = 0
    num_features = 0
    is_tensor = ext in {".npy", ".npz", ".h5"}
    columns: list[str] = []
    data_types: dict[str, str] = {}
    missing_values: dict[str, int] = {}

    if ext == ".npy":
        arr = np.load(p, allow_pickle=False, mmap_mode="r")
        meta, asset = _profile_npy_array(name, arr, size_bytes)
        arrays_info.append(meta)
        assets.append(asset)
        dtype_summary[meta["dtype"]] = 1
        num_samples = meta["shape"][0] if meta["shape"] else 1
        num_features = int(np.prod(meta["shape"][1:])) if len(meta["shape"]) > 1 else 1
        if "has_nan" in asset["flags"]:
            warnings.append("Array contains NaN values — impute or mask before training.")
        if "has_inf" in asset["flags"]:
            warnings.append("Array contains +/-Inf values — clip or normalize before training.")

    elif ext == ".npz":
        with np.load(p, allow_pickle=False) as archive:
            for key in list(archive.files)[:100]:
                arr = archive[key]
                meta, asset = _profile_npy_array(key, arr, int(arr.nbytes))
                arrays_info.append(meta)
                assets.append(asset)
                dtype_summary[meta["dtype"]] = dtype_summary.get(meta["dtype"], 0) + 1
                if meta["shape"]:
                    num_samples = max(num_samples, meta["shape"][0])
                    feats = int(np.prod(meta["shape"][1:])) if len(meta["shape"]) > 1 else 1
                    num_features = max(num_features, feats)
                if "has_nan" in asset["flags"]:
                    warnings.append(f"Array '{key}' contains NaN values.")
                if "has_inf" in asset["flags"]:
                    warnings.append(f"Array '{key}' contains Inf values.")

    elif ext == ".parquet":
        if duckdb is None:
            warnings.append("DuckDB is unavailable; skipping deep Parquet column stats.")
        else:
            con = duckdb.connect(":memory:")
            try:
                escaped = str(p).replace("'", "''")
                schema_rows = con.execute(f"DESCRIBE SELECT * FROM read_parquet('{escaped}')").fetchall()
                columns = [str(r[0]) for r in schema_rows]
                num_features = len(columns)
                if columns:
                    # Single aggregate scan instead of N+1 COUNT(*) queries per column.
                    null_exprs = [
                        f"COUNT(*) FILTER (WHERE \"{str(c).replace('\"', '\"\"')}\" IS NULL)"
                        for c in columns
                    ]
                    agg_row = con.execute(
                        f"SELECT COUNT(*), {', '.join(null_exprs)} FROM read_parquet('{escaped}')"
                    ).fetchone()
                    num_samples = int(agg_row[0])
                    null_counts = [int(agg_row[i + 1]) for i in range(len(columns))]
                else:
                    num_samples = int(con.execute(f"SELECT COUNT(*) FROM read_parquet('{escaped}')").fetchone()[0])
                    null_counts = []
                for idx, (col_name, col_type, *_) in enumerate(schema_rows):
                    c_str = str(col_name)
                    t_str = str(col_type)
                    data_types[c_str] = t_str
                    dtype_summary[t_str] = dtype_summary.get(t_str, 0) + 1
                    null_cnt = null_counts[idx]
                    missing_values[c_str] = null_cnt
                    assets.append(
                        {
                            "asset_id": c_str,
                            "name": c_str,
                            "path": c_str,
                            "modality": "array",
                            "label": t_str,
                            "size_bytes": 0,
                            "flags": ["has_missing"] if null_cnt > 0 else [],
                            "metadata": {"dtype": t_str, "missing_count": null_cnt, "total_rows": num_samples},
                        }
                    )
            finally:
                con.close()

    elif ext == ".jsonl":
        sample_keys: dict[str, str] = {}
        missing_counts: dict[str, int] = {}
        malformed_lines = 0
        line_count = 0
        with open(p, "r", encoding="utf-8", errors="replace") as fh:
            for raw in fh:
                raw = raw.strip()
                if not raw:
                    continue
                line_count += 1
                if line_count <= 2000:
                    try:
                        obj = json.loads(raw)
                        if isinstance(obj, dict):
                            for k, v in obj.items():
                                k_str = str(k)
                                sample_keys.setdefault(k_str, type(v).__name__)
                                if v is None or v == "":
                                    missing_counts[k_str] = missing_counts.get(k_str, 0) + 1
                    except json.JSONDecodeError:
                        malformed_lines += 1
        num_samples = line_count
        columns = list(sample_keys.keys())
        num_features = len(columns)
        data_types = sample_keys
        missing_values = missing_counts
        for k, t_str in sample_keys.items():
            dtype_summary[t_str] = dtype_summary.get(t_str, 0) + 1
            assets.append(
                {
                    "asset_id": k,
                    "name": k,
                    "path": k,
                    "modality": "array",
                    "label": t_str,
                    "size_bytes": 0,
                    "flags": ["has_missing"] if missing_counts.get(k, 0) > 0 else [],
                    "metadata": {"dtype": t_str, "missing_count": missing_counts.get(k, 0)},
                }
            )
        if malformed_lines > 0:
            warnings.append(f"Detected {malformed_lines} malformed JSON lines in first 2,000 records.")

    elif ext == ".h5":
        with open(p, "rb") as fh:
            magic = fh.read(8)
        is_hdf5 = magic == b"\x89HDF\r\n\x1a\n"
        if not is_hdf5:
            warnings.append("File does not start with a valid HDF5 signature.")
        warnings.append("Install h5py in the GPU worker to inspect internal HDF5 dataset groups.")
        assets.append(
            {
                "asset_id": name,
                "name": name,
                "path": name,
                "modality": "array",
                "label": "hdf5",
                "size_bytes": size_bytes,
                "flags": [] if is_hdf5 else ["invalid_header"],
                "metadata": {"valid_hdf5": is_hdf5, "size_mb": round(size_bytes / (1024 * 1024), 2)},
            }
        )
        dtype_summary["hdf5"] = 1

    total_elements = sum(a.get("elements", 0) for a in arrays_info)
    vram_mb = _estimate_float32_vram_mb(total_elements or (num_samples * max(num_features, 1)))
    advisor = _recommend_nn_vs_gbdt(
        num_samples=num_samples,
        num_features=num_features,
        dtype_summary=dtype_summary,
        is_tensor=is_tensor,
    )

    summary: dict[str, Any] = {
        "modality": "array",
        "domain": "deep_learning" if advisor["recommendation"] == "neural_network" else "tabular",
        "problem_type": "deep_learning" if advisor["recommendation"] == "neural_network" else "classification",
        "format": ext.lstrip("."),
        "rows": num_samples,
        "columns": num_features,
        "column_names": columns,
        "data_types": data_types,
        "missing_values": missing_values,
        "arrays": arrays_info,
        "dtype_summary": dtype_summary,
        "estimated_vram_mb": vram_mb,
        "size_bytes": size_bytes,
        "asset_count": len(assets),
        "advisor": advisor,
        "warnings": warnings,
    }
    return summary, assets
