from datetime import datetime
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
    expires_in: int = 300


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
    status: str
    uploaded_at: datetime
    summary: dict | None = None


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
