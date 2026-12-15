"""Isolated integration tests for the integrated resume builder endpoints."""
from io import BytesIO

import pytest
from docx import Document
from fastapi.testclient import TestClient
from pypdf import PdfReader
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models import ExternalAIConsent, Job, ResumeBuilderSetting, User
from app.security import create_access_token, hash_password


@pytest.fixture()
def builder_client():
    test_engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    TestSession = sessionmaker(bind=test_engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(test_engine)
    session = TestSession()
    candidate = User(full_name="Builder Candidate", email="builder@example.com", password_hash=hash_password("Password123"), role="candidate")
    other = User(full_name="Other Candidate", email="other@example.com", password_hash=hash_password("Password123"), role="candidate")
    admin = User(full_name="Builder Admin", email="admin-builder@example.com", password_hash=hash_password("Password123"), role="admin")
    session.add_all([candidate, other, admin])
    sample_job = Job(title="Python Developer", company="Example Co", description="Build Python APIs with FastAPI.", required_skills=["Python", "FastAPI"], min_experience=1.0)
    session.add(sample_job)
    session.commit()
    candidate_id, other_id, admin_id = candidate.id, other.id, admin.id
    job_id = sample_job.id
    session.close()

    def override_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_db
    with TestClient(app) as client:
        client.test_session_factory = TestSession
        client.headers.update({"Authorization": f"Bearer {create_access_token(str(candidate_id))}"})
        yield client, candidate_id, other_id, admin_id, job_id
    app.dependency_overrides.pop(get_db, None)
    Base.metadata.drop_all(test_engine)
    test_engine.dispose()


def resume_payload(title="Software Engineer Resume"):
    return {
        "title": title,
        "professional_title": "Software Engineer",
        "personal_information": {"full_name": "Builder Candidate", "email": "builder@example.com", "city": "Addis Ababa", "country": "Ethiopia"},
        "professional_summary": "Software engineer experienced in building web applications.",
        "education": [{"institution": "Example University", "degree": "BSc", "field": "Computer Science"}],
        "experience": [{"role": "Developer", "company": "Example Co", "description": "Built internal tools."}],
        "skills": [{"name": "Python", "category": "Programming"}],
        "projects": [], "certifications": [], "languages": [], "additional_sections": [],
        "section_order": ["Professional Summary", "Experience", "Education", "Skills"],
        "template_id": None, "appearance": {"accent": "#2563eb"}, "source_resume_id": None,
    }


def test_ai_provider_environment_configuration():
    from app.config import Settings

    configured = Settings(_env_file=None, AI_PROVIDER="gemini", GEMINI_API_KEY="server-only-test-key",
                          GEMINI_MODEL="gemini-flash-latest", AI_ENABLED="true")
    assert configured.ai_provider == "gemini"
    assert configured.ai_enabled is True
    assert configured.gemini_api_key == "server-only-test-key"
    assert configured.gemini_model == "gemini-flash-latest"


def enable_provider_for_test(client, admin_id, provider="openai", model="gpt-4o-mini"):
    headers = {"Authorization": f"Bearer {create_access_token(str(admin_id))}"}
    tested = client.post("/api/admin/resume-builder/settings/test-connection", json={"provider": provider, "model": model}, headers=headers)
    assert tested.status_code == 200, tested.text
    assert "api_key" not in tested.text.lower()
    current = client.get("/api/admin/resume-builder/settings", headers=headers).json()
    saved = client.put("/api/admin/resume-builder/settings", headers=headers, json={
        **current, "ai_provider": provider, "ai_model": model, "ai_enabled": True,
    })
    assert saved.status_code == 200, saved.text
    assert "api_key" not in saved.text.lower()
    return headers


def test_builder_crud_and_candidate_ownership(builder_client):
    client, _, other_id, _, _ = builder_client
    created = client.post("/api/resume-builder/resumes", json=resume_payload())
    assert created.status_code == 201, created.text
    resume = created.json()
    assert resume["completion_percentage"] >= 80
    assert client.get(f"/api/resume-builder/resumes/{resume['id']}").status_code == 200

    other_token = create_access_token(str(other_id))
    denied = client.get(f"/api/resume-builder/resumes/{resume['id']}", headers={"Authorization": f"Bearer {other_token}"})
    assert denied.status_code == 404

    changed = resume_payload("Updated Resume")
    changed["professional_summary"] = "Updated candidate supplied facts."
    updated = client.put(f"/api/resume-builder/resumes/{resume['id']}", json=changed)
    assert updated.status_code == 200
    assert updated.json()["title"] == "Updated Resume"
    assert client.delete(f"/api/resume-builder/resumes/{resume['id']}").status_code == 204
    assert client.get(f"/api/resume-builder/resumes/{resume['id']}").status_code == 404


def test_builder_duplicate_versions_and_restore(builder_client):
    client, _, _, _, _ = builder_client
    created = client.post("/api/resume-builder/resumes", json=resume_payload()).json()
    duplicate = client.post(f"/api/resume-builder/resumes/{created['id']}/duplicate")
    assert duplicate.status_code == 201
    assert duplicate.json()["title"].endswith("(copy)")

    first = client.post(f"/api/resume-builder/resumes/{created['id']}/versions", json={"change_description": "Initial"})
    assert first.status_code == 201
    changed = resume_payload("Changed after version")
    client.put(f"/api/resume-builder/resumes/{created['id']}", json=changed)
    restored = client.post(f"/api/resume-builder/resumes/{created['id']}/restore/{first.json()['id']}")
    assert restored.status_code == 200
    assert restored.json()["title"] == "Software Engineer Resume"
    assert len(client.get(f"/api/resume-builder/resumes/{created['id']}/versions").json()) == 1


def test_templates_exports_and_ai_unconfigured(builder_client, monkeypatch):
    from app.config import settings

    client, _, _, _, _ = builder_client
    monkeypatch.setattr(settings, "ai_provider", "openai")
    monkeypatch.setattr(settings, "ai_enabled", False)
    templates = client.get("/api/resume-builder/templates")
    assert templates.status_code == 200
    assert len(templates.json()) >= 8
    resume = client.post("/api/resume-builder/resumes", json=resume_payload()).json()
    pdf_response = client.get(f"/api/resume-builder/resumes/{resume['id']}/export/pdf")
    assert pdf_response.status_code == 200
    assert len(PdfReader(BytesIO(pdf_response.content)).pages) >= 1
    docx_response = client.get(f"/api/resume-builder/resumes/{resume['id']}/export/docx")
    assert docx_response.status_code == 200
    assert Document(BytesIO(docx_response.content)).paragraphs

    monkeypatch.setattr(settings, "resume_ai_api_key", None)
    monkeypatch.setattr(settings, "openai_api_key", None)
    state = client.get("/api/resume-builder/ai/consent").json()
    assert state["status"] == "missing"
    denied = client.post("/api/resume-builder/ai/generate-summary", json={"operation": "generate_summary", "resume_id": resume["id"]})
    assert denied.status_code == 403
    granted = client.put("/api/resume-builder/ai/consent", json={"consented": True, "policy_version": state["policy_version"]})
    assert granted.status_code == 200 and granted.json()["consented"] is True
    ai_response = client.post("/api/resume-builder/ai/generate-summary", json={"operation": "generate_summary", "resume_id": resume["id"]})
    assert ai_response.status_code == 503


def test_ai_consent_privacy_and_provider_failure(builder_client, monkeypatch):
    import httpx
    from app.config import settings
    from app.routers import resume_builder

    client, candidate_id, _, admin_id, job_id = builder_client
    created = client.post("/api/resume-builder/resumes", json=resume_payload()).json()
    monkeypatch.setattr(settings, "resume_ai_api_key", "test-key")
    monkeypatch.setattr(settings, "openai_api_key", None)
    observed = {}

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"choices": [{"message": {"content": "Software engineer experienced in web application development."}}]}

    def successful_post(url, *, headers, json, timeout):
        observed.update(json)
        return FakeResponse()

    monkeypatch.setattr(resume_builder.httpx, "post", successful_post)
    enable_provider_for_test(client, admin_id)
    consent = client.get("/api/resume-builder/ai/consent").json()
    grant = client.put("/api/resume-builder/ai/consent", json={"consented": True, "policy_version": consent["policy_version"]})
    assert grant.status_code == 200
    response = client.post("/api/resume-builder/ai/generate-summary", json={
        "operation": "generate_summary", "resume_id": created["id"],
    })
    assert response.status_code == 200
    assert response.json()["requires_approval"] is True
    assert "builder@example.com" not in str(observed)

    improved = client.post("/api/resume-builder/ai/improve-content", json={
        "operation": "improve_summary", "resume_id": created["id"], "content": "Built internal tools.",
    })
    assert improved.status_code == 200
    experience = client.post("/api/resume-builder/ai/improve-experience", json={
        "operation": "improve_experience", "resume_id": created["id"], "content": "Built internal tools.",
    })
    assert experience.status_code == 200
    skills = client.post("/api/resume-builder/ai/suggest-skills", json={
        "operation": "suggest_relevant_skills", "resume_id": created["id"], "job_id": job_id,
    })
    assert skills.status_code == 200
    optimized = client.post("/api/resume-builder/ai/optimize-for-job", json={
        "operation": "optimize_for_job", "resume_id": created["id"], "job_id": job_id,
    })
    assert optimized.status_code == 200

    state = client.get("/api/resume-builder/ai/consent").json()
    revoke = client.put("/api/resume-builder/ai/consent", json={"consented": False, "policy_version": state["policy_version"]})
    assert revoke.status_code == 200 and revoke.json()["status"] == "revoked"
    expired_call = client.post("/api/resume-builder/ai/generate-summary", json={"operation": "generate_summary", "resume_id": created["id"]})
    assert expired_call.status_code == 403

    # Expiration is enforced even if an old grant row still says consented.
    regrant = client.put("/api/resume-builder/ai/consent", json={"consented": True, "policy_version": state["policy_version"]})
    session = client.test_session_factory()
    latest = session.query(ExternalAIConsent).filter_by(user_id=candidate_id).order_by(ExternalAIConsent.id.desc()).first()
    latest.expires_at = latest.created_at.replace(year=latest.created_at.year - 2)
    session.commit(); session.close()
    assert regrant.status_code == 200
    assert client.get("/api/resume-builder/ai/consent").json()["status"] == "expired"
    expired_request = client.post("/api/resume-builder/ai/generate-summary", json={"operation": "generate_summary", "resume_id": created["id"]})
    assert expired_request.status_code == 403
    current_state = client.get("/api/resume-builder/ai/consent").json()
    client.put("/api/resume-builder/ai/consent", json={"consented": True, "policy_version": current_state["policy_version"]})

    def failed_post(*args, **kwargs):
        raise httpx.TimeoutException("provider timeout")

    monkeypatch.setattr(resume_builder.httpx, "post", failed_post)
    failed = client.post("/api/resume-builder/ai/improve-content", json={
        "operation": "improve_summary", "resume_id": created["id"], "content": "Facts supplied by candidate.",
    })
    assert failed.status_code == 502


def test_gemini_provider_uses_server_key_and_native_api(builder_client, monkeypatch):
    from app.config import settings
    from app.routers import resume_builder

    client, _, _, admin_id, _ = builder_client
    created = client.post("/api/resume-builder/resumes", json=resume_payload()).json()
    monkeypatch.setattr(settings, "gemini_api_key", "private-test-key")
    captured = {}

    class GeminiResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"candidates": [{"content": {"parts": [{"text": "Gemini-generated suggestion."}]}}]}

    def gemini_post(url, **kwargs):
        captured.update(kwargs)
        return GeminiResponse()

    monkeypatch.setattr(resume_builder.httpx, "post", gemini_post)
    admin_headers = enable_provider_for_test(client, admin_id, provider="gemini", model="gemini-test-model")
    saved_settings = client.get("/api/admin/resume-builder/settings", headers=admin_headers).json()
    assert saved_settings["ai_provider"] == "gemini"
    assert saved_settings["ai_model"] == "gemini-test-model"
    session = client.test_session_factory()
    persisted_values = [item.setting_value for item in session.query(ResumeBuilderSetting).all()]
    session.close()
    assert "private-test-key" not in str(persisted_values)
    assert "private-test-key" not in str(saved_settings)
    consent = client.get("/api/resume-builder/ai/consent").json()
    grant = client.put("/api/resume-builder/ai/consent", json={"consented": True, "policy_version": consent["policy_version"]})
    assert grant.status_code == 200
    response = client.post("/api/resume-builder/ai/generate-summary", json={
        "operation": "generate_summary", "resume_id": created["id"],
    })
    assert response.status_code == 200, response.text
    assert response.json()["provider"] == "gemini"
    assert captured["headers"]["x-goog-api-key"] == "private-test-key"
    assert "private-test-key" not in response.text


def test_gemini_invalid_key_status_is_clear_and_persisted(builder_client, monkeypatch):
    import httpx
    from app.config import settings
    from app.routers import resume_builder

    client, _, _, admin_id, _ = builder_client
    monkeypatch.setattr(settings, "gemini_api_key", "bad-key")

    def unauthorized_post(url, **kwargs):
        request = httpx.Request("POST", url)
        response = httpx.Response(403, request=request)
        raise httpx.HTTPStatusError("unauthorized", request=request, response=response)

    monkeypatch.setattr(resume_builder.httpx, "post", unauthorized_post)
    admin_headers = {"Authorization": f"Bearer {create_access_token(str(admin_id))}"}
    result = client.post("/api/admin/resume-builder/settings/test-connection", headers=admin_headers,
                         json={"provider": "gemini", "model": "gemini-flash-latest"})
    assert result.status_code == 502
    assert result.json()["detail"]["status"] == "Invalid API key"
    state = client.get("/api/admin/resume-builder/settings", headers=admin_headers).json()
    assert state["provider_status"] == "Invalid API key"
    assert "bad-key" not in str(state)


def test_ollama_uses_local_native_chat_api_without_external_consent(builder_client, monkeypatch):
    from app.config import settings
    from app.routers import resume_builder

    client, _, _, admin_id, _ = builder_client
    created = client.post("/api/resume-builder/resumes", json=resume_payload()).json()
    monkeypatch.setattr(settings, "ollama_base_url", "http://localhost:11434")
    captured = {}

    class OllamaResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"message": {"content": "Locally generated suggestion."}}

    def ollama_post(url, **kwargs):
        captured["url"] = url
        captured.update(kwargs)
        return OllamaResponse()

    monkeypatch.setattr(resume_builder.httpx, "post", ollama_post)
    enable_provider_for_test(client, admin_id, provider="ollama", model="llama-test")
    state = client.get("/api/resume-builder/ai/consent").json()
    assert state["status"] == "not_required_local"
    response = client.post("/api/resume-builder/ai/generate-summary", json={
        "operation": "generate_summary", "resume_id": created["id"],
    })
    assert response.status_code == 200, response.text
    assert response.json()["provider"] == "ollama"
    assert captured["url"].endswith("/api/chat")
    assert "Authorization" not in captured.get("headers", {})


def test_provider_admin_access_and_missing_key_errors(builder_client, monkeypatch):
    from app.config import settings

    client, _, _, admin_id, _ = builder_client
    monkeypatch.setattr(settings, "ai_provider", "openai")
    monkeypatch.setattr(settings, "ai_enabled", False)
    denied = client.get("/api/admin/resume-builder/settings")
    assert denied.status_code == 403
    monkeypatch.setattr(settings, "openai_api_key", None)
    monkeypatch.setattr(settings, "resume_ai_api_key", None)
    admin_headers = {"Authorization": f"Bearer {create_access_token(str(admin_id))}"}
    config = client.get("/api/admin/resume-builder/settings", headers=admin_headers).json()
    enable = client.put("/api/admin/resume-builder/settings", headers=admin_headers,
                        json={**config, "ai_enabled": True})
    assert enable.status_code == 422
    assert "OPENAI_API_KEY" in enable.json()["detail"]
    result = client.post("/api/admin/resume-builder/settings/test-connection", headers=admin_headers,
                         json={"provider": "openai", "model": "gpt-4o-mini"})
    assert result.status_code == 422
    assert "OPENAI_API_KEY" in result.json()["detail"]["message"]
    assert result.json()["detail"]["status"] == "API key missing"


def test_local_ai_provider_does_not_require_external_consent(builder_client, monkeypatch):
    from app.config import settings
    from app.routers import resume_builder

    client, _, _, admin_id, _ = builder_client
    created = client.post("/api/resume-builder/resumes", json=resume_payload()).json()
    monkeypatch.setattr(settings, "resume_ai_processing_mode", "local")
    monkeypatch.setattr(settings, "resume_ai_base_url", "http://127.0.0.1:11434/v1")
    monkeypatch.setattr(settings, "resume_ai_api_key", None)
    observed = {}

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"choices": [{"message": {"content": "A locally generated suggestion."}}]}

    def local_post(url, **kwargs):
        observed.update(kwargs)
        return FakeResponse()

    monkeypatch.setattr(resume_builder.httpx, "post", local_post)
    enable_provider_for_test(client, admin_id)
    state = client.get("/api/resume-builder/ai/consent").json()
    assert state["status"] == "not_required_local"
    response = client.post("/api/resume-builder/ai/generate-summary", json={
        "operation": "generate_summary", "resume_id": created["id"],
    })
    assert response.status_code == 200, response.text
    assert response.json()["processing_mode"] == "local"
    assert "headers" not in observed


def test_admin_builder_analytics_and_template_permissions(builder_client):
    client, _, _, admin_id, _ = builder_client
    candidate_denied = client.get("/api/admin/resume-builder/analytics")
    assert candidate_denied.status_code == 403
    admin_headers = {"Authorization": f"Bearer {create_access_token(str(admin_id))}"}
    analytics = client.get("/api/admin/resume-builder/analytics", headers=admin_headers)
    assert analytics.status_code == 200
    assert "total_resumes" in analytics.json()
    template = {"template_name": "Test Admin Layout", "description": "Test only", "category": "test",
                "template_configuration": {"layout": "single", "accent": "#2563eb"}, "is_active": True, "is_default": False}
    created = client.post("/api/admin/resume-builder/templates", json=template, headers=admin_headers)
    assert created.status_code == 201
    assert client.delete(f"/api/admin/resume-builder/templates/{created.json()['id']}", headers=admin_headers).status_code == 204
