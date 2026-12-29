"""Optimize composite indexes, remove exact duplicate indexes, and tune HOT updates.

Zero-data-loss migration: only adds missing btree indexes, drops strictly
redundant duplicate indexes (preserving backing PK/UNIQUE constraints used
by SQLAlchemy), and lowers fillfactor on high-churn user_project_tokens.

Revision ID: 20261229_0007
Revises: 20261229_0006
Create Date: 2026-12-29
"""

from alembic import op

revision = "20261229_0007"
down_revision = "20261229_0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Speed up latest notebook version queries per project.
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_notebooks_project_version "
        "ON notebooks (project_id, version DESC)"
    )
    # Speed up per-project token usage time-series queries.
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_token_usage_logs_project_created "
        "ON token_usage_logs (project_id, created_at)"
    )
    # Exact duplicate of primary key hourly_usage_rollups_pkey(bucket_hour).
    op.execute("DROP INDEX IF EXISTS ix_hourly_usage_rollups_bucket_hour")
    # Exact duplicate of uq_user_project_tokens_user_project (used by token_service ON CONFLICT).
    op.execute(
        "ALTER TABLE user_project_tokens "
        "DROP CONSTRAINT IF EXISTS uq_user_project_tokens"
    )
    # Leave headroom on pages for HOT updates during frequent token increments.
    op.execute("ALTER TABLE user_project_tokens SET (fillfactor = 80)")


def downgrade() -> None:
    op.execute("ALTER TABLE user_project_tokens RESET (fillfactor)")
    op.execute(
        "ALTER TABLE user_project_tokens "
        "ADD CONSTRAINT uq_user_project_tokens UNIQUE (user_id, project_id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_hourly_usage_rollups_bucket_hour "
        "ON hourly_usage_rollups (bucket_hour)"
    )
    op.execute("DROP INDEX IF EXISTS ix_token_usage_logs_project_created")
    op.execute("DROP INDEX IF EXISTS ix_notebooks_project_version")
