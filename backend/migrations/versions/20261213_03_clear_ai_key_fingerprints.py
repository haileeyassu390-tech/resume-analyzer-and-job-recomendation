"""Remove historical key-derived provider verification fingerprints.

Revision ID: 20261213_03
Revises: 20261213_02
"""
from alembic import op
import sqlalchemy as sa

revision = "20261213_03"
down_revision = "20261213_02"
branch_labels = None
depends_on = None


def upgrade():
    if "resume_builder_settings" not in sa.inspect(op.get_bind()).get_table_names():
        return
    settings = sa.table(
        "resume_builder_settings",
        sa.column("setting_key", sa.String(80)),
        sa.column("setting_value", sa.JSON()),
    )
    op.execute(settings.update().where(settings.c.setting_key == "ai_connection_verification")
               .values(setting_value={"value": None}))


def downgrade():
    # Historical fingerprints were key-derived; they cannot be safely restored.
    pass
