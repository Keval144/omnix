"""add chat_messages metadata jsonb and composite query indexes

Revision ID: 20261228_0001
Revises: 20261227_0004
Create Date: 2026-12-28 15:40:00.000000

"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "20261228_0001"
down_revision = "20261227_0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "chat_messages",
        sa.Column("metadata", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.create_index("ix_projects_user_created", "projects", ["user_id", "created_at"])
    op.create_index("ix_datasets_project_uploaded", "datasets", ["project_id", "uploaded_at"])
    op.drop_index("ix_chat_messages_session_id", table_name="chat_messages")


def downgrade() -> None:
    op.create_index("ix_chat_messages_session_id", "chat_messages", ["session_id"])
    op.drop_index("ix_datasets_project_uploaded", table_name="datasets")
    op.drop_index("ix_projects_user_created", table_name="projects")
    op.drop_column("chat_messages", "metadata")
