"""add unique constraint on user_project_tokens(user_id, project_id)

Revision ID: 20261227_0002
Revises: 20261227_0001
Create Date: 2026-12-27 13:00:00.000000

"""
from alembic import op

revision = "20261227_0002"
down_revision = "20261227_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Merge any duplicate (user_id, project_id) rows before adding the unique constraint.
    op.execute(
        """
        WITH totals AS (
            SELECT
                user_id,
                project_id,
                MIN(id::text)::uuid AS keep_id,
                SUM(total_tokens_used) AS sum_tokens,
                MAX(last_updated) AS max_updated
            FROM user_project_tokens
            GROUP BY user_id, project_id
            HAVING COUNT(*) > 1
        )
        UPDATE user_project_tokens t
        SET
            total_tokens_used = totals.sum_tokens,
            last_updated = totals.max_updated
        FROM totals
        WHERE t.id = totals.keep_id
        """
    )
    op.execute(
        """
        DELETE FROM user_project_tokens t
        USING (
            SELECT user_id, project_id, MIN(id::text)::uuid AS keep_id
            FROM user_project_tokens
            GROUP BY user_id, project_id
            HAVING COUNT(*) > 1
        ) dup
        WHERE t.user_id = dup.user_id
          AND t.project_id = dup.project_id
          AND t.id <> dup.keep_id
        """
    )
    op.create_unique_constraint(
        "uq_user_project_tokens_user_project",
        "user_project_tokens",
        ["user_id", "project_id"],
    )


def downgrade() -> None:
    op.drop_constraint(
        "uq_user_project_tokens_user_project",
        "user_project_tokens",
        type_="unique",
    )
