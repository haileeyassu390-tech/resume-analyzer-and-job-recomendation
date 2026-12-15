"""Resume upload, analysis and retrieval endpoints."""
import logging
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import Response
from sklearn.linear_model import LogisticRegression
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import Job, Match, RecommendationFeedback, Resume, User
from ..schemas import ResumeOut, ResumeProfileUpdate
from ..security import get_current_user
from ..services.analyzer import analyze_resume, calculate_ats_score
from ..services.parser import SUPPORTED_EXTENSIONS, UnsupportedFileError, extract_text
from ..services.skills import group_by_category, normalize
from ..services.recommender import JobLike, recommend
from ..services.report_pdf import build_resume_report_pdf
from ..services.activity import record_activity

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/resumes", tags=["resumes"])


@router.post("/upload", response_model=ResumeOut, status_code=status.HTTP_201_CREATED)
async def upload_resume(
    file: UploadFile = File(...),
    consent_given: bool = Form(False),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not consent_given:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Consent is required before uploading a resume")
    data = await file.read()
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File larger than {settings.max_upload_mb} MB",
        )
    try:
        text = extract_text(file.filename or "", data)
    except UnsupportedFileError:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Allowed file types: {sorted(SUPPORTED_EXTENSIONS)}",
        )
    except Exception as exc:
        logger.error(f"Error parsing resume {file.filename}: {exc}")
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"The file could not be read: {str(exc)}",
        )

    # Require at least 10 words (allowing concise resumes and scanned documents)
    if len(text.split()) < 10:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No readable text found in document. Please upload a readable PDF, DOCX, or TXT resume.",
        )

    result = analyze_resume(text)
    resume = Resume(
        user_id=user.id,
        filename=file.filename or "uploaded_resume",
        file_reference=None,
        raw_text=text,
        parsed_json=result,
        consent_given=True,
        skills=result["skills"],
        education=result["education"],
        experience_years=result["experience_years"],
        ats_score=result["ats_score"],
        analysis=result,
    )
    db.add(resume)
    db.flush()
    record_activity(
        db,
        user.id,
        "resume_analyzed",
        entity_type="resume",
        entity_id=resume.id,
        summary=f"Analyzed {resume.filename}",
    )
    db.commit()
    db.refresh(resume)
    return resume


@router.get("", response_model=list[ResumeOut])
def list_resumes(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    stmt = select(Resume).where(Resume.user_id == user.id).order_by(Resume.created_at.desc())
    return db.scalars(stmt).all()


@router.get("/{resume_id}", response_model=ResumeOut)
def get_resume(resume_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    resume = db.get(Resume, resume_id)
    if not resume or resume.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found")
    return resume


@router.get("/{resume_id}/report.pdf", response_class=Response)
def download_resume_report(
    resume_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Generate an owner-scoped PDF using the saved resume and live job corpus."""
    resume = db.get(Resume, resume_id)
    if not resume or resume.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found")

    jobs = db.scalars(select(Job)).all()
    job_like = [JobLike(j.id, j.title, j.description, j.required_skills or [], j.min_experience) for j in jobs]
    ranked = recommend(resume.raw_text, resume.skills or [], resume.experience_years, job_like, 50)

    # Keep report rankings consistent with the recommendations screen, including
    # its optional user-feedback model.
    feedback_rows = db.scalars(
        select(RecommendationFeedback).where(
            RecommendationFeedback.user_id == user.id,
            RecommendationFeedback.resume_id == resume_id,
        )
    ).all()
    ranker = None
    if len(feedback_rows) >= 4 and len({row.relevant for row in feedback_rows}) >= 2:
        features = [[row.skill_match, row.text_similarity, row.experience_fit] for row in feedback_rows]
        labels = [int(row.relevant) for row in feedback_rows]
        ranker = LogisticRegression(class_weight="balanced", random_state=0, max_iter=500).fit(features, labels)
    feedback_by_job = {row.job_id: row.relevant for row in feedback_rows}
    for item in ranked:
        item["user_feedback"] = feedback_by_job.get(item["job"].id)
        if ranker:
            features = [[item["skill_match"], item["text_similarity"], item["experience_fit"]]]
            item["score"] = round(float(ranker.predict_proba(features)[0][1] * 100), 1)
            item["ranking_method"] = "learned_from_feedback"
    ranked.sort(key=lambda item: item["score"], reverse=True)
    recommendations = ranked[:10]

    # Persist the same match information as the recommendations endpoint.
    for item in recommendations:
        item.setdefault("ranking_method", "hybrid")
        match = db.scalar(select(Match).where(Match.resume_id == resume_id, Match.job_id == item["job"].id))
        if match is None:
            match = Match(resume_id=resume_id, job_id=item["job"].id)
            db.add(match)
        match.score = item["score"]
        match.explanation_json = {
            key: item[key] for key in (
                "skill_match", "text_similarity", "experience_fit", "matched_skills",
                "missing_skills", "extra_skills", "improvement_tips", "ranking_method",
            )
        }
    db.commit()

    jobs_by_id = {job.id: job for job in jobs}
    for item in recommendations:
        item["job"] = jobs_by_id[item["job"].id]

    pdf = build_resume_report_pdf(user, resume, recommendations)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="Resume_Analysis_Report.pdf"'},
    )


@router.put("/{resume_id}/profile", response_model=ResumeOut)
def update_resume_profile(
    resume_id: int,
    profile: ResumeProfileUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Save user corrections to the extracted profile."""
    resume = db.get(Resume, resume_id)
    if not resume or resume.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found")

    skills = sorted({normalize(skill) for skill in profile.skills if skill.strip()})
    education = [item.strip() for item in profile.education if item.strip()]
    analysis = dict(resume.analysis or {})
    analysis["skills"] = skills
    analysis["skills_by_category"] = group_by_category(skills)
    analysis["education"] = education
    analysis["experience_years"] = profile.experience_years
    ats_score, suggestions = calculate_ats_score(
        resume.raw_text,
        analysis.get("contact", {}),
        analysis.get("sections", {}),
        skills,
    )
    analysis["ats_score"] = ats_score
    analysis["suggestions"] = suggestions
    resume.skills = skills
    resume.education = education
    resume.experience_years = profile.experience_years
    resume.ats_score = ats_score
    resume.analysis = analysis
    resume.parsed_json = analysis
    record_activity(
        db,
        user.id,
        "profile_updated",
        entity_type="resume",
        entity_id=resume.id,
        summary="Updated resume profile",
    )
    db.commit()
    db.refresh(resume)
    return resume


@router.delete("/{resume_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_resume(resume_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    resume = db.get(Resume, resume_id)
    if not resume or resume.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found")
    db.delete(resume)
    db.commit()
    return None
