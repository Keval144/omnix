"""reconcile drizzle and backend schema

Revision ID: 68857a66df10
Revises: add_dataset_file_name
Create Date: 2026-04-01 16:28:00.000000

"""
revision = "68857a66df10"
down_revision = "add_dataset_file_name"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Intentionally preserved as a compatibility revision:
    # datasets.status, projects.dataset_file_name, and uq_user_project_tokens
    # remain active in backend models and services.
    pass


def downgrade() -> None:
    pass
