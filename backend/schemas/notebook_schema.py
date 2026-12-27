from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class NotebookGenerateRequest(BaseModel):
    project_id: UUID
    target_column: str | None = Field(default=None, max_length=255)
    problem_type: str | None = Field(default=None, max_length=64)
    instructions: str | None = Field(default=None, max_length=2000)


class NotebookResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    notebook_id: UUID
    project_id: UUID
    notebook_path: str
    version: int
    notebook_metadata: dict | None = None
    share_token: str | None = None
    is_public: bool = False
    created_at: datetime


class NotebookDetailResponse(NotebookResponse):
    content: dict


class NotebookShareResponse(BaseModel):
    notebook_id: UUID
    share_token: str
    is_public: bool


class SharedNotebookResponse(BaseModel):
    notebook_id: UUID
    project_slug: str
    project_name: str | None = None
    version: int
    notebook_metadata: dict | None = None
    dataset_file_name: str | None = None
    dataset_summary: dict | None = None
    created_at: datetime
    content: dict


class PublicGalleryItemResponse(BaseModel):
    notebook_id: UUID
    share_token: str
    project_slug: str
    project_name: str | None = None
    version: int
    problem_type: str | None = None
    target_column: str | None = None
    dataset_file_name: str | None = None
    rows: int | None = None
    columns: int | None = None
    created_at: datetime


class NotebookHealRequest(BaseModel):
    cell_index: int = Field(ge=0)
    source: str = Field(min_length=1, max_length=20000)
    traceback: str = Field(min_length=1, max_length=10000)


class NotebookHealResponse(BaseModel):
    cell_index: int
    patched_source: str
    explanation: str


class NotebookExecuteCellRequest(BaseModel):
    cell_index: int = Field(ge=0)
    source: str = Field(min_length=1, max_length=20000)


class NotebookExecuteCellResponse(BaseModel):
    cell_index: int
    sandbox_mode: str
    stdout: str = ""
    stderr: str = ""
    images: list[str] = Field(default_factory=list)
    error: str | None = None
    duration_ms: int = 0
    timed_out: bool = False


class ExecutionStatusResponse(BaseModel):
    enabled: bool
    mode: str
    timeout_seconds: int
    max_memory_mb: int
    rate_limit_per_min: int


class NotebookDownloadUrlResponse(BaseModel):
    download_url: str | None = None
    filename: str
    expires_in: int = 300
