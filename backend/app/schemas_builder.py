"""Validated payloads for the resume builder API."""
import json
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, TypeAdapter, model_validator


class BuilderResumePayload(BaseModel):
    title: str = Field(default="Untitled resume", min_length=1, max_length=160)
    professional_title: str = Field(default="", max_length=160)
    personal_information: dict[str, Any] = Field(default_factory=dict)
    professional_summary: str = Field(default="", max_length=12000)
    education: list[dict[str, Any]] = Field(default_factory=list, max_length=40)
    experience: list[dict[str, Any]] = Field(default_factory=list, max_length=60)
    skills: list[dict[str, Any]] = Field(default_factory=list, max_length=100)
    projects: list[dict[str, Any]] = Field(default_factory=list, max_length=60)
    certifications: list[dict[str, Any]] = Field(default_factory=list, max_length=60)
    languages: list[dict[str, Any]] = Field(default_factory=list, max_length=40)
    additional_sections: list[dict[str, Any]] = Field(default_factory=list, max_length=40)
    section_order: list[str] = Field(default_factory=list, max_length=30)
    template_id: int | None = Field(default=None, gt=0)
    appearance: dict[str, Any] = Field(default_factory=dict)
    source_resume_id: int | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def validate_document_size(self):
        email = self.personal_information.get("email")
        if email:
            TypeAdapter(EmailStr).validate_python(email)
        if any(not isinstance(value, (str, bool, int, float, type(None))) or (isinstance(value, str) and len(value) > 2000)
               for value in self.personal_information.values()):
            raise ValueError("Personal information fields must be short text or display toggles")
        if len(json.dumps(self.model_dump(mode="json"), ensure_ascii=False)) > 500000:
            raise ValueError("Resume content must be 500 KB or smaller")
        return self


class BuilderResumeOut(BuilderResumePayload):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: int
    completion_percentage: int
    created_at: Any
    updated_at: Any


class VersionCreate(BaseModel):
    change_description: str = Field(default="Saved version", max_length=240)


class AIWritingRequest(BaseModel):
    operation: str = Field(min_length=1, max_length=40)
    content: str = Field(default="", max_length=12000)
    facts: dict[str, Any] = Field(default_factory=dict)
    resume_id: int | None = Field(default=None, gt=0)
    job_id: int | None = Field(default=None, gt=0)


class AIConsentUpdate(BaseModel):
    consented: bool
    policy_version: str = Field(min_length=1, max_length=40)


class TemplatePayload(BaseModel):
    template_name: str = Field(min_length=2, max_length=80)
    description: str = Field(default="", max_length=500)
    category: str = Field(default="professional", max_length=40)
    template_configuration: dict[str, Any] = Field(default_factory=dict)
    is_active: bool = True
    is_default: bool = False

    @model_validator(mode="after")
    def default_must_be_active(self):
        if self.is_default and not self.is_active:
            raise ValueError("The default template must be active")
        return self


class BuilderSettingsPayload(BaseModel):
    ai_enabled: bool
    ai_provider: Literal["openai", "gemini", "ollama"] = "openai"
    ai_model: str = Field(min_length=1, max_length=120)
    max_saved_resumes: int = Field(ge=1, le=100)
    max_document_chars: int = Field(ge=1000, le=500000)
    exports_pdf: bool = True
    exports_docx: bool = True


class AIProviderTestRequest(BaseModel):
    provider: Literal["openai", "gemini", "ollama"]
    model: str = Field(min_length=1, max_length=120)
