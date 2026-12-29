import pandas as pd

from services.data_cleaning_service import apply_cleaning_operation, audit_dataset_traps


def _dirty_df() -> pd.DataFrame:
    return pd.DataFrame(
        {
            "age": [-5, 25, 150, 32, 32, 40],
            "price": ["$1,200.50", "$800", "$500", "$950.25", "$950.25", "$300"],
            "city": [" New York", "new york ", "Boston", "UNKNOWN", "UNKNOWN", "Chicago"],
            "ap_hi": [120, 90, 140, 130, 130, 118],
            "ap_lo": [80, 110, 90, 85, 85, 78],
            "const_col": [1, 1, 1, 1, 1, 1],
        }
    )


def test_audit_detects_domain_traps():
    report = audit_dataset_traps(_dirty_df())
    ids = {t["id"] for t in report["traps"]}
    assert "dup_rows" in ids
    assert "bp_inverted" in ids
    assert "age_invalid:age" in ids
    assert "const:const_col" in ids
    assert "sentinel_str:city" in ids
    assert "text_norm:city" in ids
    assert "numeric_str:price" in ids
    assert report["score"] < 100


def test_cleaning_operations_and_diff():
    df = _dirty_df()

    # Drop invalid ages
    cleaned_age, meta_age = apply_cleaning_operation(
        df, "drop_invalid_range", column="age", params={"min_val": 0, "max_val": 120}
    )
    assert meta_age["affected_rows"] == 2
    assert len(cleaned_age) == 4
    assert "df[" in meta_age["pandas_code"]

    # Parse currency strings
    cleaned_price, meta_price = apply_cleaning_operation(df, "parse_numeric_strings", column="price")
    assert cleaned_price["price"].iloc[0] == 1200.5
    assert meta_price["affected_rows"] == 6

    # Replace disguised string sentinels
    cleaned_city, meta_city = apply_cleaning_operation(df, "replace_sentinels", column="city")
    assert meta_city["affected_rows"] == 2
    assert cleaned_city["city"].isna().sum() == 2

    # Trim & title case
    norm_city, meta_norm = apply_cleaning_operation(
        df, "trim_normalize_text", column="city", params={"case": "title"}
    )
    assert norm_city["city"].iloc[0] == "New York"
    assert norm_city["city"].iloc[1] == "New York"
    assert meta_norm["affected_rows"] >= 2

    # Drop exact duplicates
    dedup, meta_dup = apply_cleaning_operation(df, "drop_duplicates")
    assert meta_dup["affected_rows"] == 1
    assert len(dedup) == 5

    # Drop constant column
    dropped, _ = apply_cleaning_operation(df, "drop_column", column="const_col")
    assert "const_col" not in dropped.columns
