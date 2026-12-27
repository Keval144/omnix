"""optimize chat storage with composite indexes, seq_num, status, and counters

Revision ID: 20261227_0001
Revises: 20261205_0001
Create Date: 2026-12-27 12:05:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20261227_0001"
down_revision = "20261205_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Additive columns on chat_sessions (safe for existing rows)
    op.add_column(
        "chat_sessions",
        sa.Column("message_count", sa.Integer(), server_default="0", nullable=False),
    )
    op.add_column(
        "chat_sessions",
        sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=True),
    )

    # 2. Additive columns on chat_messages (safe for existing rows)
    op.add_column(
        "chat_messages",
        sa.Column("project_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "chat_messages_project_id_fkey",
        "chat_messages",
        "projects",
        ["project_id"],
        ["project_id"],
        ondelete="CASCADE",
    )
    op.add_column(
        "chat_messages",
        sa.Column("seq_num", sa.Integer(), server_default="0", nullable=False),
    )
    op.add_column(
        "chat_messages",
        sa.Column("status", sa.String(length=20), server_default="COMPLETED", nullable=False),
    )
    op.add_column(
        "chat_messages",
        sa.Column("client_message_id", sa.String(length=128), nullable=True),
    )

    # 3. Backfill project_id, seq_num, message_count, and last_message_at safely
    op.execute(
        """
        UPDATE chat_messages m
        SET project_id = s.project_id
        FROM chat_sessions s
        WHERE m.session_id = s.session_id
          AND m.project_id IS NULL
        """
    )

    op.execute(
        """
        WITH ranked AS (
            SELECT
                message_id,
                ROW_NUMBER() OVER (
                    PARTITION BY session_id
                    ORDER BY created_at ASC, message_id ASC
                ) AS rn
            FROM chat_messages
        )
        UPDATE chat_messages m
        SET seq_num = ranked.rn
        FROM ranked
        WHERE m.message_id = ranked.message_id
          AND m.seq_num = 0
        """
    )

    op.execute(
        """
        UPDATE chat_sessions s
        SET
            message_count = stats.cnt,
            last_message_at = stats.max_ts
        FROM (
            SELECT
                session_id,
                COUNT(*)::integer AS cnt,
                MAX(created_at) AS max_ts
            FROM chat_messages
            GROUP BY session_id
        ) stats
        WHERE s.session_id = stats.session_id
        """
    )

    # 4. Composite & unique indexes for fast keyset pagination and idempotency
    op.create_index(
        "ix_chat_sessions_project_created",
        "chat_sessions",
        ["project_id", "created_at"],
    )
    op.create_index(
        "ix_chat_messages_session_seq",
        "chat_messages",
        ["session_id", "seq_num"],
    )
    op.create_index(
        "ix_chat_messages_session_created_msg",
        "chat_messages",
        ["session_id", "created_at", "message_id"],
    )
    op.create_index(
        "ix_chat_messages_project_created",
        "chat_messages",
        ["project_id", "created_at", "message_id"],
    )
    op.create_unique_constraint(
        "uq_chat_messages_session_client_id",
        "chat_messages",
        ["session_id", "client_message_id"],
    )


def downgrade() -> None:
    op.drop_constraint("uq_chat_messages_session_client_id", "chat_messages", type_="unique")
    op.drop_index("ix_chat_messages_project_created", table_name="chat_messages")
    op.drop_index("ix_chat_messages_session_created_msg", table_name="chat_messages")
    op.drop_index("ix_chat_messages_session_seq", table_name="chat_messages")
    op.drop_index("ix_chat_sessions_project_created", table_name="chat_sessions")

    op.drop_column("chat_messages", "client_message_id")
    op.drop_column("chat_messages", "status")
    op.drop_column("chat_messages", "seq_num")
    op.drop_constraint("chat_messages_project_id_fkey", "chat_messages", type_="foreignkey")
    op.drop_column("chat_messages", "project_id")

    op.drop_column("chat_sessions", "last_message_at")
    op.drop_column("chat_sessions", "message_count")
