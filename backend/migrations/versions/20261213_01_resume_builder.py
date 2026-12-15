"""Create integrated resume builder tables.

Revision ID: 20261213_01
Revises:
Create Date: 2026-12-13
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20261213_01"
down_revision = None
branch_labels = None
depends_on = None


def _json_type():
    return sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade():
    # The current application bootstrap uses SQLAlchemy metadata.create_all().
    # If it has already created the module tables, record this revision without
    # trying to create them a second time.
    if "resume_templates" in sa.inspect(op.get_bind()).get_table_names():
        return
    json_type = _json_type()
    op.create_table(
        "resume_templates",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("template_name", sa.String(80), nullable=False, unique=True),
        sa.Column("description", sa.String(500), nullable=False),
        sa.Column("category", sa.String(40), nullable=False),
        sa.Column("template_configuration", json_type, nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("is_default", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_resume_templates_category", "resume_templates", ["category"])
    op.create_index("ix_resume_templates_is_active", "resume_templates", ["is_active"])

    op.create_table(
        "builder_resumes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("professional_title", sa.String(160), nullable=False),
        sa.Column("personal_information", json_type, nullable=False),
        sa.Column("professional_summary", sa.Text(), nullable=False),
        sa.Column("education", json_type, nullable=False),
        sa.Column("experience", json_type, nullable=False),
        sa.Column("skills", json_type, nullable=False),
        sa.Column("projects", json_type, nullable=False),
        sa.Column("certifications", json_type, nullable=False),
        sa.Column("languages", json_type, nullable=False),
        sa.Column("additional_sections", json_type, nullable=False),
        sa.Column("section_order", json_type, nullable=False),
        sa.Column("template_id", sa.Integer(), sa.ForeignKey("resume_templates.id", ondelete="SET NULL")),
        sa.Column("appearance", json_type, nullable=False),
        sa.Column("completion_percentage", sa.Integer(), nullable=False),
        sa.Column("source_resume_id", sa.Integer(), sa.ForeignKey("resumes.id", ondelete="SET NULL")),
        sa.Column("deleted_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_builder_resumes_user_id", "builder_resumes", ["user_id"])
    op.create_index("ix_builder_resumes_user_updated", "builder_resumes", ["user_id", "updated_at"])

    op.create_table(
        "resume_versions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("resume_id", sa.Integer(), sa.ForeignKey("builder_resumes.id", ondelete="CASCADE"), nullable=False),
        sa.Column("version_number", sa.Integer(), nullable=False),
        sa.Column("resume_snapshot", json_type, nullable=False),
        sa.Column("change_description", sa.String(240), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("resume_id", "version_number", name="uq_resume_version_number"),
    )
    op.create_index("ix_resume_versions_resume_id", "resume_versions", ["resume_id"])

    op.create_table(
        "ai_resume_requests",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("resume_id", sa.Integer(), sa.ForeignKey("builder_resumes.id", ondelete="SET NULL")),
        sa.Column("request_type", sa.String(40), nullable=False),
        sa.Column("provider", sa.String(80), nullable=False),
        sa.Column("model", sa.String(120), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("processing_time", sa.Float()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    for name, column in (("user_id", "user_id"), ("resume_id", "resume_id"), ("request_type", "request_type"), ("status", "status")):
        op.create_index(f"ix_ai_resume_requests_{name}", "ai_resume_requests", [column])

    op.create_table(
        "resume_exports",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("resume_id", sa.Integer(), sa.ForeignKey("builder_resumes.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("export_format", sa.String(12), nullable=False),
        sa.Column("template_id", sa.Integer(), sa.ForeignKey("resume_templates.id", ondelete="SET NULL")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_resume_exports_resume_id", "resume_exports", ["resume_id"])
    op.create_index("ix_resume_exports_user_id", "resume_exports", ["user_id"])

    op.create_table(
        "resume_builder_settings",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("setting_key", sa.String(80), nullable=False, unique=True),
        sa.Column("setting_value", json_type, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table("resume_builder_settings")
    op.drop_index("ix_resume_exports_user_id", table_name="resume_exports")
    op.drop_index("ix_resume_exports_resume_id", table_name="resume_exports")
    op.drop_table("resume_exports")
    op.drop_index("ix_ai_resume_requests_status", table_name="ai_resume_requests")
    op.drop_index("ix_ai_resume_requests_request_type", table_name="ai_resume_requests")
    op.drop_index("ix_ai_resume_requests_resume_id", table_name="ai_resume_requests")
    op.drop_index("ix_ai_resume_requests_user_id", table_name="ai_resume_requests")
    op.drop_table("ai_resume_requests")
    op.drop_index("ix_resume_versions_resume_id", table_name="resume_versions")
    op.drop_table("resume_versions")
    op.drop_index("ix_builder_resumes_user_updated", table_name="builder_resumes")
    op.drop_index("ix_builder_resumes_user_id", table_name="builder_resumes")
    op.drop_table("builder_resumes")
    op.drop_index("ix_resume_templates_is_active", table_name="resume_templates")
    op.drop_index("ix_resume_templates_category", table_name="resume_templates")
    op.drop_table("resume_templates")
