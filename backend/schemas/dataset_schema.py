from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class DatasetUploadResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    dataset_id: UUID
    project_id: UUID
    file_name: str
    file_path: str
    file_size: int
    file_type: str
    modality: str = "tabular"
    asset_count: int | None = None
    manifest_path: str | None = None
    uploaded_at: datetime
    summary: dict | None = None


class DatasetPresignRequest(BaseModel):
    project_id: UUID
    file_name: str = Field(..., min_length=1, max_length=255)
    file_size: int = Field(..., gt=0)
    content_type: str | None = None


class DatasetPresignResponse(BaseModel):
    use_direct_upload: bool
    upload_url: str | None = None
    storage_key: str | None = None
    content_type: str | None = None
    expires_in: int = 1800
    modality: str = "tabular"
    max_upload_bytes: int = 50 * 1024 * 1024


class DatasetConfirmRequest(BaseModel):
    project_id: UUID
    storage_key: str = Field(..., min_length=1)
    file_name: str = Field(..., min_length=1, max_length=255)
    file_size: int = Field(..., gt=0)


class DatasetDownloadUrlResponse(BaseModel):
    download_url: str | None = None
    file_name: str
    expires_in: int = 300


class DatasetSummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    dataset_id: UUID
    project_id: UUID
    file_name: str
    file_size: int
    file_type: str
    modality: str = "tabular"
    asset_count: int | None = None
    manifest_path: str | None = None
    status: str
    uploaded_at: datetime
    summary: dict | None = None
    can_revert: bool = False


class DatasetAssetItem(BaseModel):
    asset_id: str
    name: str
    path: str
    modality: str
    label: str | None = None
    size_bytes: int = 0
    width: int | None = None
    height: int | None = None
    channels: int | None = None
    duration_s: float | None = None
    sample_rate: int | None = None
    fps: float | None = None
    codec: str | None = None
    flags: list[str] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)


class DatasetAssetsResponse(BaseModel):
    dataset_id: UUID
    project_id: UUID
    modality: str
    total_assets: int
    filtered_assets: int
    page: int
    page_size: int
    total_pages: int
    labels: dict[str, int] = Field(default_factory=dict)
    folders: dict[str, int] = Field(default_factory=dict)
    assets: list[DatasetAssetItem] = Field(default_factory=list)


class SampleDatasetInfo(BaseModel):
    id: str
    name: str
    description: str
    file_name: str
    rows: int
    columns: int
    problem_type: str
    target_column: str


class UseSampleDatasetRequest(BaseModel):
    project_id: UUID
    sample_id: str = Field(..., min_length=1, max_length=64)


class DatasetRowRecord(BaseModel):
    row_index: int
    values: dict[str, str | int | float | bool | None]


class DatasetRowsResponse(BaseModel):
    dataset_id: UUID
    project_id: UUID
    file_name: str
    file_type: str
    columns: list[str]
    column_types: dict[str, str]
    missing_counts: dict[str, int]
    column_values: dict[str, list[str]] = Field(default_factory=dict)
    total_rows: int
    filtered_rows: int
    total_missing_rows: int
    page: int
    page_size: int
    total_pages: int
    rows: list[DatasetRowRecord]
    truncated: bool = False
    can_revert: bool = False


class DatasetCellEdit(BaseModel):
    row_index: int = Field(..., ge=0)
    column: str = Field(..., min_length=1)
    value: str | int | float | bool | None = None


class DatasetRowAppend(BaseModel):
    values: dict[str, str | int | float | bool | None] = Field(default_factory=dict)


class DatasetEditRequest(BaseModel):
    edits: list[DatasetCellEdit] = Field(default_factory=list, max_length=2000)
    delete_rows: list[int] = Field(default_factory=list, max_length=500)
    add_rows: list[DatasetRowAppend] = Field(default_factory=list, max_length=100)


class DatasetEditResponse(BaseModel):
    dataset_id: UUID
    project_id: UUID
    file_name: str
    file_size: int
    applied_edits: int
    deleted_rows: int
    added_rows: int
    summary: dict
    can_revert: bool = False


class DatasetCleaningRequest(BaseModel):
    op: str = Field(..., min_length=1, max_length=64)
    column: str | None = Field(default=None, max_length=255)
    params: dict = Field(default_factory=dict)


class DatasetCleaningPreviewResponse(BaseModel):
    op: str
    column: str | None = None
    affected_rows: int
    total_rows_before: int
    total_rows_after: int
    cols_before: int
    cols_after: int
    sample_diff: list[dict] = Field(default_factory=list)
    pandas_code: str
    summary_note: str


class DatasetCleaningApplyResponse(DatasetCleaningPreviewResponse):
    dataset_id: UUID
    project_id: UUID
    file_name: str
    file_size: int
    summary: dict
    cleaning_recipe: list[dict] = Field(default_factory=list)
    can_revert: bool = True
