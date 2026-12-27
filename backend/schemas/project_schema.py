from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ProjectMetadata(BaseModel):
    model_config = ConfigDict(
        extra="allow",
        json_schema_extra={
            "example": {
                "name": "Customer Churn Analysis",
                "description": "Workspace for uploading datasets and generating notebooks.",
                "tags": ["analytics", "churn"],
            }
        },
    )

    name: str | None = Field(default=None, examples=["Customer Churn Analysis"])
    description: str | None = Field(
        default=None,
        examples=["Workspace for uploading datasets and generating notebooks."],
    )
    tags: list[str] = Field(default_factory=list, examples=[["analytics", "churn"]])


class ProjectCreate(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "metadata": {
                    "name": "Customer Churn Analysis",
                    "description": "Workspace for uploading datasets and generating notebooks.",
                    "tags": ["analytics", "churn"],
                }
            }
        }
    )

    metadata: ProjectMetadata | None = None


class ProjectUpdate(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "metadata": {
                    "name": "Updated Customer Churn Analysis",
                    "description": "Renamed workspace.",
                }
            }
        }
    )

    metadata: ProjectMetadata


class ProjectResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    project_id: UUID
    project_slug: str
    dataset_path: str | None = None
    dataset_file_name: str | None = None
    notebook_path: str | None = None
    metadata: dict | None = Field(default=None, validation_alias="metadata_json")
    share_token: str | None = None
    is_public: bool = False
    created_at: datetime
    updated_at: datetime


class ProjectShareResponse(BaseModel):
    project_id: UUID
    share_token: str | None = None
    is_public: bool = False


class SharedNotebookVersionItem(BaseModel):
    version: int
    problem_type: str | None = None
    target_column: str | None = None
    created_at: datetime
    content: dict


class SharedChatMessageItem(BaseModel):
    role: str
    content: str
    status: str | None = None
    created_at: datetime


class SharedProjectResponse(BaseModel):
    """Strict public projection: ONLY notebook versions and chat messages."""

    project_name: str
    notebooks: list[SharedNotebookVersionItem]
    messages: list[SharedChatMessageItem]
