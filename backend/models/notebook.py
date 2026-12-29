import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from db.base import Base


class Notebook(Base):
    __tablename__ = "notebooks"
    __table_args__ = (
        Index("ix_notebooks_project_id", "project_id"),
        Index("ix_notebooks_project_version", "project_id", text("version DESC")),
        Index("ix_notebooks_created_at", "created_at"),
        Index("ix_notebooks_share_token", "share_token", unique=True),
    )

    notebook_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projects.project_id", ondelete="CASCADE"), nullable=False
    )
    notebook_path: Mapped[str] = mapped_column(Text, nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    notebook_metadata: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    # Deferred so listing/loading notebooks never pulls full .ipynb JSON into RAM unless requested.
    content: Mapped[dict | None] = mapped_column(JSONB, nullable=True, deferred=True)
    share_token: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True)
    is_public: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    project: Mapped["Project"] = relationship(back_populates="notebooks", lazy="raise")
