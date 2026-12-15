"""Persist versioned grants and revocations for external AI processing.

Revision ID: 20261213_02
Revises: 20261213_01
"""
from alembic import op
import sqlalchemy as sa

revision = "20261213_02"
down_revision = "20261213_01"
branch_labels = None
depends_on = None


def upgrade():
    if "external_ai_consents" in sa.inspect(op.get_bind()).get_table_names():
        return
    op.create_table(
        "external_ai_consents",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("consent_status", sa.Boolean(), nullable=False),
        sa.Column("policy_version", sa.String(40), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_external_ai_consents_user_id", "external_ai_consents", ["user_id"])
    op.create_index("ix_external_ai_consents_user_created", "external_ai_consents", ["user_id", "created_at", "id"])


def downgrade():
    if "external_ai_consents" not in sa.inspect(op.get_bind()).get_table_names():
        return
    op.drop_index("ix_external_ai_consents_user_created", table_name="external_ai_consents")
    op.drop_index("ix_external_ai_consents_user_id", table_name="external_ai_consents")
    op.drop_table("external_ai_consents")
