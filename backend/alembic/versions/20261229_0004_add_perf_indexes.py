"""add composite performance indexes for token_usage_logs and admin_audit_logs

Revision ID: 20261229_0004
Revises: 20261229_0003
Create Date: 2026-12-29 10:05:00.000000

"""
import sqlalchemy as sa
from alembic import op

revision = "20261229_0004"
down_revision = "20261229_0003"
branch_labels = None
depends_on = None


def _ensure_index(inspector: sa.Inspector, table: str, name: str, columns: list[str]) -> None:
    if table not in inspector.get_table_names():
        return
    existing = {idx["name"] for idx in inspector.get_indexes(table)}
    if name not in existing:
        op.create_index(name, table, columns)


def _drop_index_if_exists(inspector: sa.Inspector, table: str, name: str) -> None:
    if table not in inspector.get_table_names():
        return
    existing = {idx["name"] for idx in inspector.get_indexes(table)}
    if name in existing:
        op.drop_index(name, table_name=table)


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    _ensure_index(
        inspector,
        "token_usage_logs",
        "ix_token_usage_logs_user_created_at",
        ["user_id", "created_at"],
    )
    _ensure_index(
        inspector,
        "token_usage_logs",
        "ix_token_usage_logs_created_request_type",
        ["created_at", "request_type"],
    )
    _ensure_index(
        inspector,
        "admin_audit_logs",
        "ix_admin_audit_logs_action_created_at",
        ["action", "created_at"],
    )


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    _drop_index_if_exists(inspector, "admin_audit_logs", "ix_admin_audit_logs_action_created_at")
    _drop_index_if_exists(inspector, "token_usage_logs", "ix_token_usage_logs_created_request_type")
    _drop_index_if_exists(inspector, "token_usage_logs", "ix_token_usage_logs_user_created_at")
