"""Pydantic request / response schemas."""
from datetime import date, datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator


class UserCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class PasswordResetConfirm(BaseModel):
    token: str
    new_password: str = Field(min_length=8, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    full_name: str
    email: EmailStr
    role: str
    created_at: Optional[datetime] = None


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: Optional[UserOut] = None


class ResumeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    filename: str
    file_reference: Optional[str] = None
    parsed_json: Dict[str, Any] = Field(default_factory=dict)
    consent_given: bool = False
    delete_after: Optional[date] = None
    skills: List[str]
    education: List[str]
    experience_years: float
    ats_score: float
    analysis: Dict[str, Any]
    created_at: datetime


class ResumeProfileUpdate(BaseModel):
    skills: List[str] = Field(default_factory=list)
    education: List[str] = Field(default_factory=list)
    experience_years: float = Field(ge=0, le=80)


class JobCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    company: str = Field(min_length=2, max_length=200)
    company_email: Optional[EmailStr] = None
    location: str = "Remote"
    job_type: str = "Full-time"
    description: str = Field(min_length=10)
    required_skills: List[str] = []
    source: Optional[str] = Field(default="manual", max_length=255)
    min_experience: float = 0.0
    salary_min: Optional[float] = Field(default=None, ge=0)
    salary_max: Optional[float] = Field(default=None, ge=0)

    @model_validator(mode="after")
    def validate_salary_range(self):
        if self.salary_min is not None and self.salary_max is not None and self.salary_max < self.salary_min:
            raise ValueError("Maximum salary must be greater than or equal to minimum salary")
        return self


class JobOut(JobCreate):
    model_config = ConfigDict(from_attributes=True)
    id: int
    created_at: Optional[datetime] = None
class Recommendation(BaseModel):
    job: JobOut
    score: float
    skill_match: float
    text_similarity: float
    experience_fit: float
    matched_skills: List[str]
    missing_skills: List[str]
    extra_skills: List[str] = Field(default_factory=list)
    improvement_tips: List[str] = Field(default_factory=list)
    user_feedback: Optional[bool] = None
    ranking_method: str = "hybrid"
    feedback_samples: int = 0


class RecommendationFeedbackIn(BaseModel):
    resume_id: int
    job_id: int
    relevant: bool


class SkillTrend(BaseModel):
    skill: str
    job_count: int
    share_percent: float
