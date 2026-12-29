from datetime import datetime
from uuid import UUID

from pydantic import AliasChoices, BaseModel, ConfigDict, Field

from models.chat import ChatMessageStatus, ChatRole


class ChatMessageCreate(BaseModel):
    project_id: UUID
    content: str = Field(min_length=1, max_length=16000)
    session_id: UUID | None = None
    client_message_id: str | None = Field(default=None, max_length=128)


class ChatMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    message_id: UUID
    session_id: UUID
    project_id: UUID | None = None
    seq_num: int = 0
    role: ChatRole
    status: ChatMessageStatus = ChatMessageStatus.COMPLETED
    content: str
    metadata: dict | None = Field(
        default=None,
        validation_alias=AliasChoices("metadata_json", "metadata"),
    )
    created_at: datetime


class ChatSessionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    session_id: UUID
    project_id: UUID
    created_at: datetime
    message_count: int = 0
    last_message_at: datetime | None = None


class ChatSessionInfoResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    session_id: UUID
    project_id: UUID
    created_at: datetime
    total_tokens_used: int
    message_count: int = 0
    last_message_at: datetime | None = None
    project_metadata: dict | None


class ChatMessagePage(BaseModel):
    items: list[ChatMessageResponse]
    next_cursor: UUID | None
    has_more: bool
