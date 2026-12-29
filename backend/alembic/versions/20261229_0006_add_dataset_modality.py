"""Add modality, asset_count, and manifest_path columns to datasets.

Revision ID: 20261229_0006
Revises: 20261229_0005
Create Date: 2026-12-29
"""

from alembic import op
import sqlalchemy as sa

revision = "20261229_0006"
down_revision = "20261229_0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "datasets",
        sa.Column("modality", sa.String(length=32), nullable=False, server_default="tabular"),
    )
    op.add_column("datasets", sa.Column("asset_count", sa.Integer(), nullable=True))
    op.add_column("datasets", sa.Column("manifest_path", sa.Text(), nullable=True))
    op.create_index("ix_datasets_modality", "datasets", ["modality"])


def downgrade() -> None:
    op.drop_index("ix_datasets_modality", table_name="datasets")
    op.drop_column("datasets", "manifest_path")
    op.drop_column("datasets", "asset_count")
    op.drop_column("datasets", "modality")
