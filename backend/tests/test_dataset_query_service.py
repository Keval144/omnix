import pandas as pd

from services.chat_tools import CHAT_TOOLS
from services.dataset_query_service import (
    format_dataset_query_for_prompt,
    run_dataset_query_on_dataframe,
)


def _sample_df() -> pd.DataFrame:
    return pd.DataFrame(
        {
            "id": [1, 2, 3, 4, 5, 6],
            "age": [9000, 18000, 22000, 50000, 25000, None],
            "gender": ["F", "M", "F", "F", "M", "M"],
            "cardio": [0, 1, 0, 1, 1, 0],
        }
    )


def test_query_dataset_tool_is_registered():
    names = {t["function"]["name"] for t in CHAT_TOOLS}
    assert "query_dataset" in names


def test_invalid_ages_or_filter_count():
    df = _sample_df()
    result = run_dataset_query_on_dataframe(
        df,
        operation="count",
        filters=[
            {"column": "age", "op": "lt", "value": 10957},
            {"column": "age", "op": "gt", "value": 43830},
        ],
        logic="or",
    )
    assert result["total_rows"] == 6
    assert result["matching_rows"] == 2
    assert result["match_pct"] == round((2 / 6) * 100, 4)
    formatted = format_dataset_query_for_prompt(result)
    assert "Matching rows: 2" in formatted
    assert "OR" in formatted


def test_query_dataset_and_filter_and_summary():
    df = _sample_df()
    result = run_dataset_query_on_dataframe(
        df,
        operation="summary",
        column="age",
        filters=[{"column": "gender", "op": "eq", "value": "F"}],
        logic="and",
    )
    assert result["matching_rows"] == 3
    assert result["summary"]["min"] == 9000.0
    assert result["summary"]["max"] == 50000.0


def test_query_dataset_missing_and_value_counts():
    df = _sample_df()
    miss = run_dataset_query_on_dataframe(df, operation="missing", column="age")
    assert miss["missing_count"] == 1

    vc = run_dataset_query_on_dataframe(df, operation="value_counts", column="gender")
    assert vc["value_counts"][0]["count"] == 3


def test_query_dataset_rejects_bad_column_and_op():
    df = _sample_df()
    bad_col = run_dataset_query_on_dataframe(
        df,
        operation="count",
        filters=[{"column": "nope", "op": "gt", "value": 1}],
    )
    assert "error" in bad_col

    bad_op = run_dataset_query_on_dataframe(
        df,
        operation="count",
        filters=[{"column": "age", "op": "eval", "value": "1"}],
    )
    assert "error" in bad_op


def test_validate_readonly_sql_blocks_unsafe_statements():
    from services.dataset_query_service import validate_readonly_sql

    assert validate_readonly_sql("SELECT COUNT(*) FROM data") is None
    assert validate_readonly_sql("WITH x AS (SELECT * FROM data) SELECT COUNT(*) FROM x") is None
    assert validate_readonly_sql("DROP TABLE data") is not None
    assert validate_readonly_sql("SELECT * FROM read_csv_auto('/etc/passwd')") is not None
    assert validate_readonly_sql("COPY data TO '/tmp/x.csv'") is not None
    assert validate_readonly_sql("SELECT 1; DROP TABLE data") is not None
    assert validate_readonly_sql("SELECT 1 -- comment") is not None
    assert validate_readonly_sql("SELECT 'drop;table' AS safe_lit FROM data") is None


def test_parquet_sidecar_never_reuses_truncated_cache_for_exact_query(tmp_path):
    from services.duckdb_engine import ensure_parquet_sidecar, is_duckdb_available, run_dataset_query_duckdb

    if not is_duckdb_available():
        return

    csv_file = tmp_path / "big.csv"
    rows = ["age,val"] + [f"{i},{i * 2}" for i in range(1, 26)]
    csv_file.write_text("\n".join(rows), encoding="utf-8")

    # Simulate grid read caching only first 5 rows.
    ensure_parquet_sidecar(str(csv_file), delimiter=",", max_rows=5)
    # Exact query MUST rebuild untruncated sidecar and report all 25 rows!
    res = run_dataset_query_duckdb(str(csv_file), delimiter=",", operation="count")
    assert res is not None
    assert res["total_rows"] == 25
    assert res["matching_rows"] == 25


def test_illegal_age_fallback_and_sql_execution(tmp_path):
    import asyncio
    from services.dataset_query_service import (
        build_schema_card,
        detect_fallback_dataset_queries,
        run_sql_query_async,
    )

    csv_file = tmp_path / "patients.csv"
    csv_file.write_text("age,ap_hi\n-5,120\n25,110\n150,130\n40,125\n", encoding="utf-8")
    summary = {
        "rows": 4,
        "column_names": ["age", "ap_hi"],
        "column_types": {"age": "int64", "ap_hi": "int64"},
        "missing_values": {"age": 0, "ap_hi": 0},
        "numeric_summary": {"age": {"min": -5, "median": 32.5, "max": 150}},
    }
    card = build_schema_card(summary)
    assert "YEARS" in card

    fallbacks = detect_fallback_dataset_queries("how many ages are illegal?", summary)
    assert len(fallbacks) >= 1
    assert fallbacks[0]["tool"] == "run_sql_query"

    from unittest.mock import patch

    with patch("services.dataset_query_service.resolve_storage_path", return_value=str(csv_file)):
        res = asyncio.run(
            run_sql_query_async(
                file_path=str(csv_file),
                file_type="csv",
                sql=fallbacks[0]["sql"],
                label=fallbacks[0]["label"],
                pandas_code=fallbacks[0]["pandas_code"],
            )
        )
    assert "error" not in res, res
    assert res["total_rows"] == 4
    assert res["sample_rows"][0]["invalid_count"] == 2
    assert res["sample_rows"][0]["below_0"] == 1
    assert res["sample_rows"][0]["above_120"] == 1
    assert "pandas_code" in res and "sql" in res


def test_age_in_days_schema_card_and_fallback():
    from services.dataset_query_service import build_schema_card, detect_fallback_dataset_queries

    summary = {
        "rows": 70000,
        "column_names": ["age", "cardio"],
        "column_types": {"age": "int64", "cardio": "int64"},
        "numeric_summary": {"age": {"min": 10798, "median": 19703, "max": 23713}},
    }
    assert "DAYS" in build_schema_card(summary)
    fallbacks = detect_fallback_dataset_queries("how many ages are illegal?", summary)
    assert "43830" in fallbacks[0]["sql"]
