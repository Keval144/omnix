"""add notebook, heal, and eda values to token_request_type enum

Revision ID: 20261228_0002
Revises: 20261228_0001
Create Date: 2026-12-28 17:00:00.000000

"""
from alembic import op

revision = "20261228_0002"
down_revision = "20261228_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        with op.get_context().autocommit_block():
            op.execute("ALTER TYPE token_request_type ADD VALUE IF NOT EXISTS 'NOTEBOOK'")
            op.execute("ALTER TYPE token_request_type ADD VALUE IF NOT EXISTS 'HEAL'")
            op.execute("ALTER TYPE token_request_type ADD VALUE IF NOT EXISTS 'EDA'")


def downgrade() -> None:
    # PostgreSQL does not support removing individual enum values cleanly without recreating the type.
    pass
