import pandas as pd
import pytest

from services.dataset_analyzer import (
    DatasetAnalyzer,
    _detect_csv_delimiter,
    _edit_local_dataset_file,
    read_dataset_rows,
)


def _create_sample_csv(tmp_path) -> str:
    path = tmp_path / "customers.csv"
    df = pd.DataFrame(
        {
            "id": [1, 2, 3, 4, 5],
            "name": ["Alice", "Bob", None, "Diana", "Eve"],
            "age": [30.0, None, 25.0, 40.0, None],
            "city": ["NYC", "LA", "NYC", "", "SF"],
            "churn": [0, 1, 0, 0, 1],
        }
    )
    df.to_csv(path, index=False)
    return str(path)


def test_read_dataset_rows_and_missing_filters(tmp_path):
    csv_path = _create_sample_csv(tmp_path)

    full = read_dataset_rows(csv_path, page=1, page_size=10)
    assert full["total_rows"] == 5
    assert full["filtered_rows"] == 5
    assert full["total_missing_rows"] == 4
    assert full["missing_counts"]["name"] == 1
    assert full["missing_counts"]["age"] == 2
    assert full["missing_counts"]["city"] == 1
    assert full["missing_counts"]["churn"] == 0
    assert [r["row_index"] for r in full["rows"]] == [0, 1, 2, 3, 4]

    missing_only = read_dataset_rows(csv_path, missing_only=True)
    assert missing_only["filtered_rows"] == 4
    assert [r["row_index"] for r in missing_only["rows"]] == [1, 2, 3, 4]

    missing_age = read_dataset_rows(csv_path, missing_column="age")
    assert missing_age["filtered_rows"] == 2
    assert [r["row_index"] for r in missing_age["rows"]] == [1, 4]

    searched = read_dataset_rows(csv_path, search="diana")
    assert searched["filtered_rows"] == 1
    assert searched["rows"][0]["row_index"] == 3
    assert searched["rows"][0]["values"]["name"] == "Diana"

    sorted_desc = read_dataset_rows(csv_path, sort_by="id", sort_dir="desc")
    assert [r["row_index"] for r in sorted_desc["rows"]] == [4, 3, 2, 1, 0]


def test_edit_local_dataset_file_cells_add_delete(tmp_path):
    csv_path = _create_sample_csv(tmp_path)

    result = _edit_local_dataset_file(
        csv_path,
        edits=[
            {"row_index": 1, "column": "age", "value": "29"},
            {"row_index": 2, "column": "name", "value": "Charlie"},
            {"row_index": 3, "column": "city", "value": "Austin"},
            {"row_index": 4, "column": "age", "value": 33.5},
        ],
        delete_rows=[0],
        add_rows=[{"values": {"id": 6, "name": "Frank", "age": 28, "city": "Boston", "churn": 0}}],
    )

    assert result["applied_edits"] == 4
    assert result["deleted_rows"] == 1
    assert result["added_rows"] == 1
    assert result["summary"]["rows"] == 5
    assert result["summary"]["missing_values"]["name"] == 0
    assert result["summary"]["missing_values"]["age"] == 0
    assert result["summary"]["missing_values"]["city"] == 0

    after = read_dataset_rows(csv_path, missing_only=True)
    assert after["total_missing_rows"] == 0
    assert after["total_rows"] == 5

    all_after = read_dataset_rows(csv_path, page=1, page_size=10)
    names = [r["values"]["name"] for r in all_after["rows"]]
    assert names == ["Bob", "Charlie", "Diana", "Eve", "Frank"]


def test_edit_local_dataset_file_invalid_column_raises(tmp_path):
    csv_path = _create_sample_csv(tmp_path)
    with pytest.raises(ValueError, match="Unknown column"):
        _edit_local_dataset_file(
            csv_path,
            edits=[{"row_index": 0, "column": "does_not_exist", "value": "x"}],
            delete_rows=[],
            add_rows=[],
        )


def test_read_and_edit_xlsx(tmp_path):
    xlsx_path = tmp_path / "sales.xlsx"
    df = pd.DataFrame({"region": ["East", "West", None], "revenue": [100.0, None, 300.0]})
    df.to_excel(xlsx_path, index=False)

    grid = read_dataset_rows(str(xlsx_path), missing_only=True)
    assert grid["total_rows"] == 3
    assert grid["total_missing_rows"] == 2

    res = _edit_local_dataset_file(
        str(xlsx_path),
        edits=[
            {"row_index": 1, "column": "revenue", "value": 200},
            {"row_index": 2, "column": "region", "value": "North"},
        ],
        delete_rows=[],
        add_rows=[],
    )
    assert res["summary"]["missing_values"]["region"] == 0
    assert res["summary"]["missing_values"]["revenue"] == 0


def test_semicolon_csv_auto_detected_and_preserved_on_edit(tmp_path):
    csv_path = tmp_path / "cardio.csv"
    csv_path.write_text(
        "id;age;gender;height;weight;ap_hi;ap_lo;cholesterol;gluc;smoke;alco;active;cardio\n"
        "0;18393;2;168;62.0;110;80;1;1;0;0;1;0\n"
        "1;20228;1;156;85.0;140;90;3;1;0;0;1;1\n",
        encoding="utf-8",
    )

    assert _detect_csv_delimiter(str(csv_path)) == ";"

    summary = DatasetAnalyzer.analyze(str(csv_path))
    assert summary["rows"] == 2
    assert summary["columns"] == 13
    assert summary["column_names"][:5] == ["id", "age", "gender", "height", "weight"]
    assert summary["column_types"]["weight"] == "float64"

    grid = read_dataset_rows(str(csv_path), page=1, page_size=10)
    assert len(grid["columns"]) == 13
    assert grid["rows"][0]["values"]["id"] == 0
    assert grid["rows"][0]["values"]["age"] == 18393
    assert grid["rows"][0]["values"]["weight"] == 62.0

    edit_res = _edit_local_dataset_file(
        str(csv_path),
        edits=[{"row_index": 0, "column": "weight", "value": "63.5"}],
        delete_rows=[],
        add_rows=[],
    )
    assert edit_res["applied_edits"] == 1
    assert ";" in csv_path.read_text(encoding="utf-8").splitlines()[0]
    after = read_dataset_rows(str(csv_path), page=1, page_size=10)
    assert after["rows"][0]["values"]["weight"] == 63.5


@pytest.mark.parametrize("delimiter", [",", ";", "\t", "|"])
def test_detect_csv_delimiter_variants(tmp_path, delimiter):
    csv_path = tmp_path / "sample.csv"
    csv_path.write_text(
        f"a{delimiter}b{delimiter}c\n1{delimiter}2{delimiter}3\n4{delimiter}5{delimiter}6\n",
        encoding="utf-8",
    )
    assert _detect_csv_delimiter(str(csv_path)) == delimiter
    grid = read_dataset_rows(str(csv_path), page=1, page_size=10)
    assert grid["columns"] == ["a", "b", "c"]
    assert grid["rows"][0]["values"] == {"a": 1, "b": 2, "c": 3}


def test_column_filters_text_numeric_and_search_modes(tmp_path):
    csv_path = _create_sample_csv(tmp_path)

    # Top unique values are returned for quick multi-select checkboxes
    base = read_dataset_rows(csv_path, page=1, page_size=10)
    assert "NYC" in base["column_values"]["city"]
    assert "Alice" in base["column_values"]["name"]

    # Text operators
    contains = read_dataset_rows(csv_path, column_filters=[{"column": "name", "op": "contains", "value": "li"}])
    assert [r["values"]["name"] for r in contains["rows"]] == ["Alice"]

    eq_text = read_dataset_rows(csv_path, column_filters=[{"column": "city", "op": "equals", "value": "nyc"}])
    assert [r["row_index"] for r in eq_text["rows"]] == [0, 2]

    neq_text = read_dataset_rows(csv_path, column_filters=[{"column": "city", "op": "not_equals", "value": "nyc"}])
    assert [r["row_index"] for r in neq_text["rows"]] == [1, 3, 4]

    starts = read_dataset_rows(csv_path, column_filters=[{"column": "name", "op": "starts_with", "value": "d"}])
    assert [r["values"]["name"] for r in starts["rows"]] == ["Diana"]

    in_vals = read_dataset_rows(csv_path, column_filters=[{"column": "city", "op": "in", "values": ["NYC", "SF"]}])
    assert [r["row_index"] for r in in_vals["rows"]] == [0, 2, 4]

    # Missing / not missing
    is_miss = read_dataset_rows(csv_path, column_filters=[{"column": "age", "op": "is_missing"}])
    assert [r["row_index"] for r in is_miss["rows"]] == [1, 4]

    not_miss = read_dataset_rows(csv_path, column_filters=[{"column": "age", "op": "is_not_missing"}])
    assert [r["row_index"] for r in not_miss["rows"]] == [0, 2, 3]

    # Numeric operators & between (order-independent bounds)
    gt_age = read_dataset_rows(csv_path, column_filters=[{"column": "age", "op": "gt", "value": 28}])
    assert [r["row_index"] for r in gt_age["rows"]] == [0, 3]

    between_age = read_dataset_rows(
        csv_path,
        column_filters=[{"column": "age", "op": "between", "value": 35, "value2": 25}],
    )
    assert [r["row_index"] for r in between_age["rows"]] == [0, 2]

    # Multi-column AND combination
    combined = read_dataset_rows(
        csv_path,
        column_filters=[
            {"column": "city", "op": "equals", "value": "NYC"},
            {"column": "age", "op": "gte", "value": 30},
        ],
    )
    assert [r["row_index"] for r in combined["rows"]] == [0]

    # Search modes: exact & regex & invalid regex error
    exact = read_dataset_rows(csv_path, search="ny", search_mode="exact")
    assert exact["filtered_rows"] == 0

    exact_hit = read_dataset_rows(csv_path, search="nyc", search_mode="exact")
    assert [r["row_index"] for r in exact_hit["rows"]] == [0, 2]

    regex_hit = read_dataset_rows(csv_path, search="^(alice|eve)$", search_mode="regex")
    assert [r["row_index"] for r in regex_hit["rows"]] == [0, 4]

    with pytest.raises(ValueError, match="Invalid regular expression"):
        read_dataset_rows(csv_path, search="[unclosed", search_mode="regex")

    with pytest.raises(ValueError, match="Unsupported filter operator"):
        read_dataset_rows(csv_path, column_filters=[{"column": "age", "op": "eval_hack", "value": "1"}])


@pytest.mark.asyncio
async def test_dataset_edit_backup_revert_and_cleanup(tmp_path):
    from datetime import datetime, timezone
    from unittest.mock import AsyncMock, MagicMock, patch
    from uuid import uuid4

    from models.dataset import Dataset, DatasetStatus
    from services.dataset_service import DatasetService
    from utils.storage import ORIGINAL_BACKUP_SUFFIX, delete_storage_object

    storage_root = tmp_path / "storage"
    user_dir = storage_root / "datasets" / "u1" / "proj"
    user_dir.mkdir(parents=True)
    csv_file = user_dir / "data.csv"
    original_csv = "id,name,age\n1,Alice,30\n2,Bob,25\n"
    csv_file.write_text(original_csv, encoding="utf-8")

    dataset = Dataset(
        dataset_id=uuid4(),
        project_id=uuid4(),
        file_name="data.csv",
        file_path="/datasets/u1/proj/data.csv",
        file_size=len(original_csv),
        file_type="csv",
        summary={"rows": 2, "columns": 3, "column_names": ["id", "name", "age"]},
        status=DatasetStatus.READY,
        uploaded_at=datetime.now(timezone.utc),
    )

    mock_session = MagicMock()
    mock_session.commit = AsyncMock()
    mock_session.refresh = AsyncMock()

    svc = DatasetService(mock_session)
    with patch("utils.storage.get_settings") as mock_settings:
        mock_settings.return_value.storage_root = storage_root
        mock_settings.return_value.is_s3_configured = False

        with (
            patch.object(svc, "get_latest_dataset_for_download", new=AsyncMock(return_value=dataset)),
            patch("services.dataset_service.invalidate_dataset_cache", new=AsyncMock()),
        ):
            assert svc._can_revert_dataset(dataset, "u1") is False

            edit_res = await svc.edit_dataset(
                project_id=dataset.project_id,
                user_id="u1",
                edits=[{"row_index": 0, "column": "name", "value": "Alicia"}],
                delete_rows=[],
                add_rows=[],
            )
            assert edit_res["can_revert"] is True
            assert (user_dir / f"data.csv{ORIGINAL_BACKUP_SUFFIX}").exists()
            assert "Alicia" in csv_file.read_text(encoding="utf-8")
            assert svc._can_revert_dataset(dataset, "u1") is True

            # Second edit must NOT overwrite the original backup.
            await svc.edit_dataset(
                project_id=dataset.project_id,
                user_id="u1",
                edits=[{"row_index": 0, "column": "name", "value": "Ally"}],
                delete_rows=[],
                add_rows=[],
            )
            assert (user_dir / f"data.csv{ORIGINAL_BACKUP_SUFFIX}").read_text(encoding="utf-8") == original_csv

            revert_res = await svc.revert_dataset_to_original(dataset.project_id, "u1")
            assert revert_res["can_revert"] is False
            assert csv_file.read_text(encoding="utf-8") == original_csv
            assert svc._can_revert_dataset(dataset, "u1") is False

        # Storage cleanup removes main file and .omnix_orig backup.
        delete_storage_object(dataset.file_path, allowed_user_id="u1")
        assert not csv_file.exists()
        assert not (user_dir / f"data.csv{ORIGINAL_BACKUP_SUFFIX}").exists()
