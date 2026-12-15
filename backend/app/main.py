"""FastAPI application entry point."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text

from .config import settings
from .database import Base, engine
from .routers import auth, dashboards, jobs, resumes, resume_builder

Base.metadata.create_all(bind=engine)

# Add salary columns to existing databases as well as newly created tables.
job_columns = {column["name"] for column in inspect(engine).get_columns("jobs")}
resume_columns = {column["name"] for column in inspect(engine).get_columns("resumes")}
user_columns = {column["name"] for column in inspect(engine).get_columns("users")}
user_indexes = {index["name"] for index in inspect(engine).get_indexes("users")}
with engine.begin() as connection:
    if "last_activity_at" not in user_columns:
        activity_datetime_type = "TIMESTAMP WITH TIME ZONE" if engine.dialect.name == "postgresql" else "DATETIME"
        connection.execute(text(f"ALTER TABLE users ADD COLUMN last_activity_at {activity_datetime_type}"))
    if "ix_users_last_activity_at" not in user_indexes:
        connection.execute(text("CREATE INDEX ix_users_last_activity_at ON users (last_activity_at)"))
    if "salary_min" not in job_columns:
        connection.execute(text("ALTER TABLE jobs ADD COLUMN salary_min FLOAT"))
    if "salary_max" not in job_columns:
        connection.execute(text("ALTER TABLE jobs ADD COLUMN salary_max FLOAT"))
    if "company_email" not in job_columns:
        connection.execute(text("ALTER TABLE jobs ADD COLUMN company_email VARCHAR(320)"))
    if "source" not in job_columns:
        connection.execute(text("ALTER TABLE jobs ADD COLUMN source VARCHAR(255) DEFAULT 'manual'"))
    if "file_reference" not in resume_columns:
        connection.execute(text("ALTER TABLE resumes ADD COLUMN file_reference VARCHAR(500)"))
    if "parsed_json" not in resume_columns:
        connection.execute(text("ALTER TABLE resumes ADD COLUMN parsed_json JSON NOT NULL DEFAULT '{}'"))
    if "consent_given" not in resume_columns:
        connection.execute(text("ALTER TABLE resumes ADD COLUMN consent_given BOOLEAN NOT NULL DEFAULT FALSE"))
    if "delete_after" not in resume_columns:
        connection.execute(text("ALTER TABLE resumes ADD COLUMN delete_after DATE"))
app = FastAPI(
    title="Resume Analyzer & Job Recommendation System",
    description="An Intelligent Web-Based System for Automated Resume Parsing, ATS Scoring and Personalized Job Matching",
    version="1.0.0",
)

origins = settings.allowed_origins
if isinstance(origins, str):
    origins = [o.strip() for o in origins.split(",")]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins if origins else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(auth.public_router)
app.include_router(resumes.router)
app.include_router(jobs.router)
app.include_router(dashboards.admin_router)
app.include_router(dashboards.candidate_router)
app.include_router(resume_builder.router)
app.include_router(resume_builder.admin_router)


@app.get("/api/health", tags=["system"])
def health():
    return {"status": "ok", "app": "Resume Analyzer & Job Recommender"}
