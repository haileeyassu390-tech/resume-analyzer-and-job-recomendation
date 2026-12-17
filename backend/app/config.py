"""Application configuration loaded from environment variables / .env file."""
import json
from typing import List, Literal, Union
from pydantic import AliasChoices, Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "sqlite:///./resume_analyzer.db"
    secret_key: str = "change-me-in-production-must-be-secure-32chars"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    upload_dir: str = "uploads"
    max_upload_mb: int = 5
    resume_builder_max_per_candidate: int = 20
    resume_builder_max_document_chars: int = 150000
    resume_ai_api_key: str | None = None
    resume_ai_base_url: str = "https://api.openai.com/v1"
    resume_ai_model: str = "gpt-4o-mini"
    resume_ai_processing_mode: Literal["external", "local"] = "external"
    ai_provider: Literal["openai", "gemini", "ollama"] = Field(default="gemini", validation_alias=AliasChoices("AI_PROVIDER", "ai_provider"))
    ai_enabled: bool = Field(default=False, validation_alias=AliasChoices("AI_ENABLED", "ai_enabled"))
    openai_api_key: str | None = Field(default=None, validation_alias=AliasChoices("OPENAI_API_KEY", "openai_api_key"))
    openai_base_url: str = Field(default="", validation_alias=AliasChoices("OPENAI_BASE_URL", "openai_base_url"))
    openai_model: str = Field(default="gpt-4o-mini", validation_alias=AliasChoices("OPENAI_MODEL", "openai_model"))
    gemini_api_key: str | None = Field(default=None, validation_alias=AliasChoices("GEMINI_API_KEY", "GOOGLE_API_KEY", "gemini_api_key"))
    gemini_base_url: str = Field(default="https://generativelanguage.googleapis.com/v1beta", validation_alias=AliasChoices("GEMINI_BASE_URL", "gemini_base_url"))
    gemini_model: str = Field(default="gemini-flash-latest", validation_alias=AliasChoices("GEMINI_MODEL", "gemini_model"))
    ollama_base_url: str = Field(default="http://localhost:11434", validation_alias=AliasChoices("OLLAMA_BASE_URL", "ollama_base_url"))
    ollama_model: str = Field(default="llama3.2", validation_alias=AliasChoices("OLLAMA_MODEL", "ollama_model"))
    resume_ai_timeout_seconds: int = 45
    resume_ai_requests_per_hour: int = 20
    allowed_origins: Union[List[str], str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "https://resume-analyzer-and-job-recomendation.onrender.com",
    ]
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from_email: str | None = None
    smtp_starttls: bool = True
    public_app_url: str = "https://resume-analyzer-and-job-recomendation.onrender.com"

    @field_validator("allowed_origins", mode="before")
    @classmethod
    def parse_allowed_origins(cls, v):
        if isinstance(v, str):
            v = v.strip()
            if v.startswith("[") and v.endswith("]"):
                try:
                    return json.loads(v)
                except Exception:
                    pass
            return [origin.strip() for origin in v.split(",") if origin.strip()]
        return v


settings = Settings()
