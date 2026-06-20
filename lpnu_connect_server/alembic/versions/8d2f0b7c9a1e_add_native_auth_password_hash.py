"""add native auth password hash

Revision ID: 8d2f0b7c9a1e
Revises: 639792ed52b1
Create Date: 2026-04-29 00:00:00.000000

"""

from alembic import op
import sqlalchemy as sa


revision = "8d2f0b7c9a1e"
down_revision = "639792ed52b1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("password_hash", sa.String(length=255), nullable=True))
    op.execute("UPDATE users SET password_hash = 'disabled' WHERE password_hash IS NULL")
    op.alter_column("users", "password_hash", nullable=False)
    op.create_index(
        "uq_users_email_lower",
        "users",
        [sa.text("lower(email)")],
        unique=True,
        postgresql_where=sa.text("email IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_users_email_lower", table_name="users")
    op.drop_column("users", "password_hash")
