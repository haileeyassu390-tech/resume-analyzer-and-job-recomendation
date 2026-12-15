"""Integration tests for the REST API (uses an SQLite database)."""
import os
from io import BytesIO
import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader

from app.database import Base, SessionLocal, engine
from app.main import app
from app.models import Job, User
from app.security import hash_password
from app.routers import auth as auth_router
from app.config import settings

client = TestClient(app)
RESUME = (
    "John Doe\njohn.doe@example.com | +251 911 234 567 | github.com/johndoe\n\n"
    "Summary\nSoftware engineer with 2 years of experience building web applications.\n\n"
    "Skills\nPython FastAPI Docker Git React PostgreSQL REST API C++\n\n"
    "Experience\nDeveloped and implemented backend services improving speed by 30%. " * 12 +
    "\n\nEducation\nBSc in Computer Science\n"
).encode("utf-8")


@pytest.fixture(autouse=True, scope="module")
def fresh_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    # Seed admin and sample job for integration tests
    db = SessionLocal()
    db.add(
        User(
            full_name="System Admin",
            email="admin@example.com",
            password_hash=hash_password("Admin12345"),
            role="admin",
        )
    )
    db.add(
        Job(
            title="Junior Python Backend Developer",
            company="TechNova",
            location="Addis Ababa",
            job_type="Full-time",
            description="Build REST APIs with FastAPI and PostgreSQL.",
            required_skills=["python", "fastapi", "postgresql"],
            min_experience=1.0,
        )
    )
    db.commit()
    db.close()

    yield
    engine.dispose()
    if os.path.exists("test.db"):
        try:
            os.remove("test.db")
        except OSError:
            pass


def auth_headers():
    client.post(
        "/api/auth/register",
        json={"full_name": "Test User", "email": "t@example.com", "password": "Password123"},
    )
    res = client.post("/api/auth/login", data={"username": "t@example.com", "password": "Password123"})
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_health():
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_public_stats_are_database_backed():
    response = client.get("/api/public/stats")
    assert response.status_code == 200
    stats = response.json()
    assert stats["open_jobs"] == 1
    assert stats["candidates"] == 0
    assert stats["resume_analyses"] == 0


def test_duplicate_registration_rejected():
    payload = {"full_name": "Dup User", "email": "dup@example.com", "password": "Password123"}
    res1 = client.post("/api/auth/register", json=payload)
    assert res1.status_code == 201
    res2 = client.post("/api/auth/register", json=payload)
    assert res2.status_code == 409


def test_wrong_password_rejected():
    headers = auth_headers()
    assert headers["Authorization"].startswith("Bearer ")
    res = client.post("/api/auth/login", data={"username": "t@example.com", "password": "wrong-pass"})
    assert res.status_code == 401


def test_password_recovery_uses_expiring_signed_link_and_invalidates_it(monkeypatch):
    client.post("/api/auth/register", json={"full_name": "Recovery User", "email": "recovery@example.com", "password": "Password123"})
    sent = {}
    monkeypatch.setattr(settings, "smtp_host", "smtp.test")
    monkeypatch.setattr(settings, "smtp_from_email", "noreply@example.test")
    monkeypatch.setattr(settings, "public_app_url", "https://hajobema.example")
    monkeypatch.setattr(auth_router, "_send_reset_email", lambda email, link: sent.update(email=email, link=link))

    requested = client.post("/api/auth/password-reset/request", json={"email": "recovery@example.com"})
    assert requested.status_code == 202
    assert requested.json()["message"].startswith("If an account exists")
    assert sent["email"] == "recovery@example.com"
    assert sent["link"].startswith("https://hajobema.example/forgot-password?token=")
    token = sent["link"].split("token=", 1)[1]

    reset = client.post("/api/auth/password-reset/confirm", json={"token": token, "new_password": "NewPassword456"})
    assert reset.status_code == 200
    assert client.post("/api/auth/password-reset/confirm", json={"token": token, "new_password": "AnotherPassword789"}).status_code == 400
    assert client.post("/api/auth/login", data={"username": "recovery@example.com", "password": "Password123"}).status_code == 401
    assert client.post("/api/auth/login", data={"username": "recovery@example.com", "password": "NewPassword456"}).status_code == 200


def test_upload_requires_auth():
    res = client.post("/api/resumes/upload", files={"file": ("cv.txt", RESUME)})
    assert res.status_code == 401


def test_upload_and_analyze_resume():
    res = client.post("/api/resumes/upload", files={"file": ("cv.txt", RESUME)}, data={"consent_given": "true"}, headers=auth_headers())
    assert res.status_code == 201
    body = res.json()
    assert "python" in body["skills"]
    assert 0 <= body["ats_score"] <= 100
    assert body["filename"] == "cv.txt"
    assert "experience_years" in body


def test_job_creation_parses_skills_and_experience_from_description():
    login = client.post("/api/auth/login", data={"username": "admin@example.com", "password": "Admin12345"})
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    response = client.post("/api/jobs", headers=headers, json={
        "title": "Python API Developer",
        "company": "Example Technology",
        "description": "Build Python FastAPI services with PostgreSQL. Requires 3+ years of relevant experience.",
        "required_skills": [],
    })
    assert response.status_code == 201
    assert {"python", "fastapi", "postgresql"} <= set(response.json()["required_skills"])
    assert response.json()["min_experience"] == 3


def test_unsupported_file_type():
    res = client.post("/api/resumes/upload", files={"file": ("cv.exe", b"x" * 400)}, data={"consent_given": "true"}, headers=auth_headers())
    assert res.status_code == 415


def test_recommendations_and_job_save():
    headers = auth_headers()
    # Upload resume
    upload_res = client.post("/api/resumes/upload", files={"file": ("cv.txt", RESUME)}, data={"consent_given": "true"}, headers=headers)
    assert upload_res.status_code == 201
    resume_id = upload_res.json()["id"]

    # Get recommendations
    rec_res = client.get(f"/api/jobs/recommendations/{resume_id}?top_n=5", headers=headers)
    assert rec_res.status_code == 200
    recs = rec_res.json()
    assert len(recs) > 0
    first_job_id = recs[0]["job"]["id"]
    assert "improvement_tips" in recs[0]
    assert "extra_skills" in recs[0]

    # Add enough labeled jobs to activate the feedback-trained ranking model.
    db = SessionLocal()
    additional_jobs = [
        Job(title="Python API Engineer", company="Company A", description="Build Python FastAPI services with PostgreSQL", required_skills=["python", "fastapi"], min_experience=1),
        Job(title="Java Platform Engineer", company="Company B", description="Develop Java Spring Boot services and Docker deployments", required_skills=["java", "spring boot"], min_experience=2),
        Job(title="Data Scientist", company="Company C", description="Analyze data using Python machine learning and pandas", required_skills=["python", "machine learning"], min_experience=2),
    ]
    db.add_all(additional_jobs)
    db.commit()
    for job in additional_jobs:
        db.refresh(job)
    labeled_jobs = [first_job_id, *[job.id for job in additional_jobs]]
    db.close()
    for job_id, relevant in zip(labeled_jobs, [True, False, True, False]):
        feedback_res = client.post(
            "/api/jobs/feedback/recommendation",
            json={"resume_id": resume_id, "job_id": job_id, "relevant": relevant},
            headers=headers,
        )
        assert feedback_res.status_code == 200
    refreshed = client.get(f"/api/jobs/recommendations/{resume_id}?top_n=5", headers=headers).json()
    assert next(item for item in refreshed if item["job"]["id"] == first_job_id)["user_feedback"] is True
    assert all(item["ranking_method"] == "learned_from_feedback" for item in refreshed)
    assert all(item["feedback_samples"] == 4 for item in refreshed)

    trends_res = client.get("/api/jobs/skill-trends")
    assert trends_res.status_code == 200
    assert any(item["skill"] == "python" for item in trends_res.json())

    # Save job
    save_res = client.post(f"/api/jobs/{first_job_id}/save", headers=headers)
    assert save_res.status_code == 201

    # Get saved jobs
    saved_res = client.get("/api/jobs/saved/me", headers=headers)
    assert saved_res.status_code == 200
    assert any(j["id"] == first_job_id for j in saved_res.json())


def test_pdf_report_download_contains_saved_analysis_and_job_matches():
    headers = auth_headers()
    uploaded = client.post(
        "/api/resumes/upload",
        files={"file": ("verified-cv.txt", RESUME)},
        data={"consent_given": "true"},
        headers=headers,
    )
    assert uploaded.status_code == 201
    resume_id = uploaded.json()["id"]

    # Exercise page overflow handling with a long real job description field.
    db = SessionLocal()
    job = db.query(Job).first()
    job.description = (job.description + " Role responsibilities include building reliable services. ") * 500
    db.commit()
    db.close()

    response = client.get(f"/api/resumes/{resume_id}/report.pdf", headers=headers)
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/pdf")
    assert "attachment" in response.headers["content-disposition"]
    assert ".pdf" in response.headers["content-disposition"]
    assert response.content.startswith(b"%PDF-")

    reader = PdfReader(BytesIO(response.content))
    assert len(reader.pages) > 1
    extracted = "\n".join(page.extract_text() or "" for page in reader.pages)
    assert "Test User" in extracted
    assert "verified-cv.txt" in extracted
    assert "ATS score" in extracted
    assert "python" in extracted.lower()
    assert "Junior Python Backend Developer" in extracted
    assert "Matched skills" in extracted

    # A valid token for another account cannot access this resume report.
    client.post(
        "/api/auth/register",
        json={"full_name": "Other User", "email": "other@example.com", "password": "Password123"},
    )
    other_login = client.post("/api/auth/login", data={"username": "other@example.com", "password": "Password123"})
    other_headers = {"Authorization": f"Bearer {other_login.json()['access_token']}"}
    denied = client.get(f"/api/resumes/{resume_id}/report.pdf", headers=other_headers)
    assert denied.status_code == 404


def test_admin_and_candidate_dashboard_permissions_and_real_stats():
    candidate_headers = auth_headers()
    candidate = client.get("/api/auth/me", headers=candidate_headers).json()
    admin_login = client.post("/api/auth/login", data={"username": "admin@example.com", "password": "Admin12345"})
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    assert client.get("/api/admin/overview").status_code == 401
    assert client.get("/api/admin/overview", headers=candidate_headers).status_code == 403
    assert client.get("/api/candidate/dashboard", headers=admin_headers).status_code == 403

    overview = client.get("/api/admin/overview", headers=admin_headers)
    assert overview.status_code == 200
    metrics = overview.json()
    assert metrics["total_candidates"] >= 1
    assert metrics["total_administrators"] >= 1
    assert metrics["total_resume_analyses"] >= 1
    assert metrics["total_job_recommendations"] >= 1

    performers = client.get("/api/admin/top-performers", headers=admin_headers)
    assert performers.status_code == 200
    ranked_candidate = next(item for item in performers.json()["items"] if item["candidate_id"] == candidate["id"])
    assert ranked_candidate["profile_completion"] >= 50
    assert ranked_candidate["completed_analyses"] >= 1
    assert "email" not in ranked_candidate
    assert "protected characteristics" in performers.json()["ranking_method"].lower()

    candidate_dashboard = client.get("/api/candidate/dashboard", headers=candidate_headers)
    assert candidate_dashboard.status_code == 200
    dashboard = candidate_dashboard.json()
    assert dashboard["analysis_count"] >= 1
    assert dashboard["ranking"]["rank"] >= 1
    assert dashboard["resume_history"]

    profile = client.get(f"/api/admin/candidates/{candidate['id']}", headers=admin_headers)
    assert profile.status_code == 200
    assert "raw_text" not in profile.json()

    new_users = client.get("/api/admin/users/new?query=t%40example.com", headers=admin_headers)
    assert new_users.status_code == 200
    assert any(item["id"] == candidate["id"] for item in new_users.json()["items"])

    active_users = client.get("/api/admin/users/active?active_days=30", headers=admin_headers)
    assert active_users.status_code == 200
    assert any(item["id"] == candidate["id"] for item in active_users.json()["items"])

    analytics = client.get("/api/admin/analytics?period=monthly", headers=admin_headers)
    assert analytics.status_code == 200
    assert len(analytics.json()["labels"]) == 12
    assert len(analytics.json()["registrations"]) == 12

    job = client.get("/api/jobs?limit=1").json()[0]
    viewed = client.post(f"/api/jobs/{job['id']}/view", headers=candidate_headers)
    assert viewed.status_code == 200
    activity = client.get("/api/candidate/activity", headers=candidate_headers)
    assert activity.status_code == 200
    assert any(item["type"] == "job_view" for item in activity.json()["items"])
