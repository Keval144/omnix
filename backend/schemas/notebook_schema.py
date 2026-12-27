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
    created_at: datetime


class NotebookDetailResponse(NotebookResponse):
    content: dict


class NotebookDownloadUrlResponse(BaseModel):
    download_url: str | None = None
    filename: str
    expires_in: int = 300
