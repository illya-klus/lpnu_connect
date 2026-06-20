"""schema_drift_fixes

Revision ID: 1b520479d2c0
Revises: 9cd937d617ed
Create Date: 2026-05-12 16:09:09.405467

"""

from alembic import op
import sqlalchemy as sa


revision = "1b520479d2c0"
down_revision = "9cd937d617ed"
branch_labels = None
depends_on = None


def _has_column(table: str, column: str) -> bool:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    return column in {c["name"] for c in inspector.get_columns(table)}


def upgrade() -> None:
    if not _has_column("notifications", "sender_id"):
        op.add_column(
            "notifications",
            sa.Column("sender_id", sa.String(length=128), nullable=True),
        )
    if not _has_column("notifications", "post_id"):
        op.add_column(
            "notifications",
            sa.Column("post_id", sa.String(), nullable=True),
        )
        op.create_foreign_key(
            "fk_notifications_post_id_posts",
            "notifications",
            "posts",
            ["post_id"],
            ["id"],
            ondelete="CASCADE",
        )

    op.create_index(
        op.f("ix_notifications_user_uid"),
        "notifications",
        ["user_uid"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_notifications_user_uid"), table_name="notifications")
    if _has_column("notifications", "post_id"):
        op.drop_constraint(
            "fk_notifications_post_id_posts", "notifications", type_="foreignkey"
        )
        op.drop_column("notifications", "post_id")
    if _has_column("notifications", "sender_id"):
        op.drop_column("notifications", "sender_id")
