"""add notebook content jsonb and chat session summary cache

Revision ID: 20261205_0001
Revises: 68857a66df10
Create Date: 2026-12-05 13:10:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20261205_0001"
down_revision = "68857a66df10"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "notebooks",
        sa.Column("content", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.add_column(
        "chat_sessions",
        sa.Column("summary", sa.Text(), nullable=True),
    )
    op.add_column(
        "chat_sessions",
        sa.Column("summary_message_count", sa.Integer(), server_default="0", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("chat_sessions", "summary_message_count")
    op.drop_column("chat_sessions", "summary")
    op.drop_column("notebooks", "content")
