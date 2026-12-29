"""add hourly_usage_rollups table

Revision ID: 20261229_0005
Revises: 20261229_0004
Create Date: 2026-12-29 10:10:00.000000

"""
import sqlalchemy as sa
from alembic import op

revision = "20261229_0005"
down_revision = "20261229_0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "hourly_usage_rollups" in inspector.get_table_names():
        return

    op.create_table(
        "hourly_usage_rollups",
        sa.Column("bucket_hour", sa.DateTime(timezone=True), primary_key=True, nullable=False),
        sa.Column("total_tokens", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("total_requests", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("active_users", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_hourly_usage_rollups_bucket_hour", "hourly_usage_rollups", ["bucket_hour"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "hourly_usage_rollups" in inspector.get_table_names():
        op.drop_index("ix_hourly_usage_rollups_bucket_hour", table_name="hourly_usage_rollups")
        op.drop_table("hourly_usage_rollups")
