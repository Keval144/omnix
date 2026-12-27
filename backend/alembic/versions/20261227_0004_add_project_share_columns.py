"""add share_token and is_public columns to projects

Revision ID: 20261227_0004
Revises: 20261227_0003
Create Date: 2026-12-27 14:30:00.000000

"""
import sqlalchemy as sa
from alembic import op

revision = "20261227_0004"
down_revision = "20261227_0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("projects", sa.Column("share_token", sa.String(length=64), nullable=True))
    op.add_column(
        "projects",
        sa.Column("is_public", sa.Boolean(), server_default="false", nullable=False),
    )
    op.create_index("ix_projects_share_token", "projects", ["share_token"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_projects_share_token", table_name="projects")
    op.drop_column("projects", "is_public")
    op.drop_column("projects", "share_token")
