"""Regression and parity tests for Phase 1–3 performance optimizations."""

from __future__ import annotations

import os
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from services.dataset_analyzer import (  # noqa: E402
    _edit_local_dataset_file,
    _read_dataset_rows_local,
    read_dataset_rows,
)
from services.dataset_query_service import (  # noqa: E402
    _run_query_from_path,
    run_dataset_query_on_dataframe,
)
from services.duckdb_engine import (  # noqa: E402
    invalidate_parquet_sidecar,
    is_duckdb_available,
    read_dataset_rows_duckdb,
    run_dataset_query_duckdb,
)
from services.experiment_service import (  # noqa: E402
    clear_experiment_cache,
    run_experiments_on_dataframe,
)


def _make_sample_csv(tmp_path: Path, n_rows: int = 200) -> str:
    rng = np.random.default_rng(7)
    df = pd.DataFrame(
        {
            "customer_id": np.arange(1, n_rows + 1),
            "age": [np.nan if i % 10 == 0 else float(20 + (i % 45)) for i in range(n_rows)],
            "monthly_charges": np.round(rng.uniform(10.0, 200.0, size=n_rows), 2),
            "city": [None if i % 15 == 0 else ("London" if i % 3 == 0 else "Tokyo") for i in range(n_rows)],
            "notes": ["" if i % 12 == 0 else f"note_{i}_100%" for i in range(n_rows)],
            "churn": rng.choice([0, 1], size=n_rows, p=[0.7, 0.3]),
        }
    )
    csv_path = tmp_path / "parity.csv"
    df.to_csv(csv_path, index=False)
    return str(csv_path)


def test_experiment_service_handles_over_15k_rows_pandas3():
    """Regression test for pandas 3.x groupby().apply() dropping target_col."""
    rng = np.random.default_rng(42)
    n_rows = 16_000
    df = pd.DataFrame(
        {
            "age": rng.integers(18, 70, size=n_rows).astype(float),
            "score": rng.normal(0, 1, size=n_rows),
            "gender": rng.choice(["F", "M"], size=n_rows),
            "churn": rng.choice([0, 1], size=n_rows, p=[0.72, 0.28]),
        }
    )
    clear_experiment_cache()
    result = run_experiments_on_dataframe(
        df,
        experiments=["class_balance", "smote_test", "model_comparison", "bias_audit"],
        summary={"target_column": "churn"},
    )
    assert "error" not in result
    assert result["sampled"] is True
    assert result["rows_used"] == 15_000
    exp_names = {r["experiment"] for r in result["results"]}
    assert exp_names == {"class_balance", "smote_test", "model_comparison", "bias_audit"}


@pytest.mark.skipif(not is_duckdb_available(), reason="DuckDB not installed")
def test_duckdb_rows_parity_with_pandas(tmp_path):
    csv_path = _make_sample_csv(tmp_path, n_rows=200)
    try:
        cases = [
            {"page": 1, "page_size": 20},
            {"page": 3, "page_size": 15, "sort_by": "monthly_charges", "sort_dir": "desc"},
            {"page": 1, "page_size": 20, "missing_only": True},
            {"page": 1, "page_size": 20, "missing_column": "city"},
            {"page": 1, "page_size": 20, "search": "london", "search_mode": "contains"},
            {"page": 1, "page_size": 20, "search": "100%", "search_mode": "contains"},
            {"page": 1, "page_size": 20, "search": "tokyo", "search_mode": "exact"},
            {"page": 1, "page_size": 20, "search": r"note_1\d_", "search_mode": "regex"},
            {
                "page": 1,
                "page_size": 20,
                "column_filters": [
                    {"column": "monthly_charges", "op": "gt", "value": 80},
                    {"column": "city", "op": "equals", "value": "London"},
                ],
            },
            {
                "page": 1,
                "page_size": 20,
                "column_filters": [{"column": "age", "op": "between", "value": 25, "value2": 40}],
            },
            {
                "page": 1,
                "page_size": 20,
                "column_filters": [{"column": "city", "op": "in", "values": ["Tokyo"]}],
            },
        ]
        for kwargs in cases:
            pd_res = _read_dataset_rows_local(csv_path, **kwargs)
            ddb_res = read_dataset_rows_duckdb(csv_path, total_source_rows=200, delimiter=",", **kwargs)
            assert ddb_res is not None
            assert ddb_res["columns"] == pd_res["columns"], kwargs
            assert ddb_res["total_rows"] == pd_res["total_rows"], kwargs
            assert ddb_res["filtered_rows"] == pd_res["filtered_rows"], kwargs
            assert ddb_res["total_missing_rows"] == pd_res["total_missing_rows"], kwargs
            assert ddb_res["missing_counts"] == pd_res["missing_counts"], kwargs
            assert [r["row_index"] for r in ddb_res["rows"]] == [r["row_index"] for r in pd_res["rows"]], kwargs
    finally:
        invalidate_parquet_sidecar(csv_path)


@pytest.mark.skipif(not is_duckdb_available(), reason="DuckDB not installed")
def test_duckdb_query_service_parity_and_sql_safety(tmp_path):
    csv_path = _make_sample_csv(tmp_path, n_rows=200)
    df = pd.read_csv(csv_path)
    try:
        # Count + numeric filter
        pd_cnt = run_dataset_query_on_dataframe(
            df, operation="count", filters=[{"column": "monthly_charges", "op": "gt", "value": 100}]
        )
        ddb_cnt = run_dataset_query_duckdb(
            csv_path, delimiter=",", operation="count", filters=[{"column": "monthly_charges", "op": "gt", "value": 100}]
        )
        assert ddb_cnt is not None
        assert ddb_cnt["matching_rows"] == pd_cnt["matching_rows"]

        # nunique + missing
        pd_nu = run_dataset_query_on_dataframe(df, operation="nunique", column="city")
        ddb_nu = run_dataset_query_duckdb(csv_path, delimiter=",", operation="nunique", column="city")
        assert ddb_nu["unique_count"] == pd_nu["unique_count"]
        assert ddb_nu["missing_count"] == pd_nu["missing_count"]

        # SQL injection attempt in value must be safely parameterized
        inj = run_dataset_query_duckdb(
            csv_path,
            delimiter=",",
            operation="count",
            filters=[{"column": "city", "op": "eq", "value": "Tokyo' OR '1'='1"}],
        )
        assert inj is not None
        assert inj["matching_rows"] == 0

        # Invalid regex raises ValueError cleanly
        with pytest.raises(ValueError):
            read_dataset_rows_duckdb(csv_path, total_source_rows=200, delimiter=",", search="[unclosed", search_mode="regex")
    finally:
        invalidate_parquet_sidecar(csv_path)


def test_duckdb_disable_fallback(tmp_path, monkeypatch):
    csv_path = _make_sample_csv(tmp_path, n_rows=50)
    monkeypatch.setenv("DISABLE_DUCKDB", "1")
    assert is_duckdb_available() is False
    res = read_dataset_rows(csv_path, page=1, page_size=10)
    assert res["total_rows"] == 50
    assert len(res["rows"]) == 10


def test_edit_local_dataset_updates_summary_without_reread_and_invalidates_sidecar(tmp_path):
    csv_path = _make_sample_csv(tmp_path, n_rows=100)
    # Warm sidecar first
    res_before = read_dataset_rows(csv_path, page=1, page_size=10)
    assert res_before["total_rows"] == 100
    orig_val = res_before["rows"][0]["values"]["monthly_charges"]
    new_val = round(float(orig_val) + 50.0, 2)

    edit_res = _edit_local_dataset_file(
        csv_path,
        edits=[{"row_index": 0, "column": "monthly_charges", "value": str(new_val)}],
        delete_rows=[],
        add_rows=[],
    )
    assert edit_res["applied_edits"] == 1
    assert edit_res["summary"]["rows"] == 100

    res_after = read_dataset_rows(csv_path, page=1, page_size=10)
    assert res_after["rows"][0]["values"]["monthly_charges"] == new_val
    invalidate_parquet_sidecar(csv_path)
