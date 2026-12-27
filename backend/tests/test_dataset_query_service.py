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
