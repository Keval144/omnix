"""add share_token and is_public columns to notebooks

Revision ID: 20261227_0003
Revises: 20261227_0002
Create Date: 2026-12-27 13:15:00.000000

"""
import sqlalchemy as sa
from alembic import op

revision = "20261227_0003"
down_revision = "20261227_0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("notebooks", sa.Column("share_token", sa.String(length=64), nullable=True))
    op.add_column(
        "notebooks",
        sa.Column("is_public", sa.Boolean(), server_default="false", nullable=False),
    )
    op.create_index("ix_notebooks_share_token", "notebooks", ["share_token"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_notebooks_share_token", table_name="notebooks")
    op.drop_column("notebooks", "is_public")
    op.drop_column("notebooks", "share_token")
