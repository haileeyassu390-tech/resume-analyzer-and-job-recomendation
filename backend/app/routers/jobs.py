"""Job CRUD (admin), recommendations and saved jobs (candidate)."""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sklearn.linear_model import LogisticRegression
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Feedback, Job, Match, RecommendationFeedback, Resume, SavedJob, User
from ..schemas import JobCreate, JobOut, Recommendation, RecommendationFeedbackIn, SkillTrend
from ..security import get_current_user, require_admin
from ..services.recommender import JobLike, recommend
from ..services.skills import normalize
from ..services.job_parser import parse_job_description
from ..services.activity import record_activity

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


@router.post("", response_model=JobOut, status_code=status.HTTP_201_CREATED)
def create_job(payload: JobCreate, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    data = payload.model_dump()
    parsed = parse_job_description(data["title"], data["description"])
    data["required_skills"] = sorted({normalize(s) for s in [*parsed["required_skills"], *data["required_skills"]] if s.strip()})
    if data["min_experience"] <= 0:
        data["min_experience"] = parsed["min_experience"]
    data["created_at"] = datetime.now(timezone.utc)
    job = Job(**data)
    db.add(job)
    db.commit()
    db.refresh(job)
    return job


@router.put("/{job_id}", response_model=JobOut)
def update_job(
    job_id: int,
    payload: JobCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")

    data = payload.model_dump()
    parsed = parse_job_description(data["title"], data["description"])
    data["required_skills"] = sorted({normalize(skill) for skill in [*parsed["required_skills"], *data["required_skills"]] if skill.strip()})
    if data["min_experience"] <= 0:
        data["min_experience"] = parsed["min_experience"]
    for field, value in data.items():
        setattr(job, field, value)

    db.commit()
    db.refresh(job)
    return job


@router.get("", response_model=list[JobOut])
def list_jobs(
    q: str | None = Query(None, description="search title or company"),
    skip: int = 0,
    limit: int = Query(50, le=100),
    db: Session = Depends(get_db),
):
    stmt = select(Job).order_by(Job.created_at.desc())
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(Job.title.ilike(like), Job.company.ilike(like), Job.location.ilike(like)))
    return db.scalars(stmt.offset(skip).limit(limit)).all()


@router.get("/recommendations/{resume_id}", response_model=list[Recommendation])
def get_recommendations(
    resume_id: int,
    top_n: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    resume = db.get(Resume, resume_id)
    if not resume or resume.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resume not found")
    jobs = db.scalars(select(Job)).all()
    job_like = [JobLike(j.id, j.title, j.description, j.required_skills, j.min_experience) for j in jobs]
    by_id = {j.id: j for j in jobs}
    ranked = recommend(resume.raw_text, resume.skills, resume.experience_years, job_like, max(top_n, 50))
    feedback_rows = db.scalars(select(RecommendationFeedback).where(RecommendationFeedback.user_id == user.id)).all()
    labeled = [row for row in feedback_rows if row.resume_id == resume_id]
    ranker = None
    if len(labeled) >= 4 and len({row.relevant for row in labeled}) >= 2:
        features = [[row.skill_match, row.text_similarity, row.experience_fit] for row in labeled]
        labels = [int(row.relevant) for row in labeled]
        ranker = LogisticRegression(class_weight="balanced", random_state=0, max_iter=500).fit(features, labels)
    feedback_by_job = {row.job_id: row.relevant for row in labeled}
    for item in ranked:
        features = [[item["skill_match"], item["text_similarity"], item["experience_fit"]]]
        item["user_feedback"] = feedback_by_job.get(item["job"].id)
        item["feedback_samples"] = len(labeled)
        if ranker:
            item["score"] = round(float(ranker.predict_proba(features)[0][1] * 100), 1)
            item["ranking_method"] = "learned_from_feedback"
    ranked.sort(key=lambda item: item["score"], reverse=True)
    ranked = ranked[:top_n]
    for item in ranked:
        item.setdefault("ranking_method", "hybrid")
        item["job"] = by_id[item["job"].id]
        match = db.scalar(select(Match).where(Match.resume_id == resume_id, Match.job_id == item["job"].id))
        explanation = {
            "skill_match": item["skill_match"],
            "text_similarity": item["text_similarity"],
            "experience_fit": item["experience_fit"],
            "matched_skills": item["matched_skills"],
            "missing_skills": item["missing_skills"],
            "extra_skills": item.get("extra_skills", []),
            "improvement_tips": item.get("improvement_tips", []),
            "ranking_method": item["ranking_method"],
        }
        if match is None:
            match = Match(resume_id=resume_id, job_id=item["job"].id)
            db.add(match)
        match.score = item["score"]
        match.explanation_json = explanation
    if ranked:
        record_activity(
            db,
            user.id,
            "recommendations_generated",
            entity_type="resume",
            entity_id=resume.id,
            summary=f"Generated {len(ranked)} job recommendations",
            quantity=len(ranked),
        )
    db.commit()
    return ranked


@router.post("/feedback/recommendation")
def submit_recommendation_feedback(
    payload: RecommendationFeedbackIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    resume = db.get(Resume, payload.resume_id)
    job = db.get(Job, payload.job_id)
    if not resume or resume.user_id != user.id:
        raise HTTPException(status_code=404, detail="Resume not found")
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    job_like = [JobLike(job.id, job.title, job.description, job.required_skills, job.min_experience)]
    features = recommend(resume.raw_text, resume.skills, resume.experience_years, job_like, top_n=1)[0]
    saved = db.scalar(select(RecommendationFeedback).where(
        RecommendationFeedback.user_id == user.id,
        RecommendationFeedback.resume_id == resume.id,
        RecommendationFeedback.job_id == job.id,
    ))
    if saved is None:
        saved = RecommendationFeedback(user_id=user.id, resume_id=resume.id, job_id=job.id)
        db.add(saved)
    saved.relevant = payload.relevant
    saved.skill_match = features["skill_match"]
    saved.text_similarity = features["text_similarity"]
    saved.experience_fit = features["experience_fit"]
    match = db.scalar(select(Match).where(Match.resume_id == resume.id, Match.job_id == job.id))
    if match is None:
        match = Match(
            resume_id=resume.id,
            job_id=job.id,
            score=features["score"],
            explanation_json={
                "skill_match": features["skill_match"],
                "text_similarity": features["text_similarity"],
                "experience_fit": features["experience_fit"],
            },
        )
        db.add(match)
        db.flush()
    feedback = db.scalar(select(Feedback).where(Feedback.match_id == match.id))
    if feedback is None:
        feedback = Feedback(match_id=match.id, useful=payload.relevant)
        db.add(feedback)
    else:
        feedback.useful = payload.relevant
    db.commit()
    return {"saved": True, "relevant": payload.relevant}


@router.get("/skill-trends", response_model=list[SkillTrend])
def get_skill_trends(db: Session = Depends(get_db), limit: int = Query(12, ge=1, le=30)):
    jobs = db.scalars(select(Job)).all()
    counts: dict[str, int] = {}
    for job in jobs:
        parsed = parse_job_description(job.title, job.description)
        skills = {normalize(skill) for skill in [*(job.required_skills or []), *parsed["required_skills"]]}
        for skill in skills:
            counts[skill] = counts.get(skill, 0) + 1
    total = max(len(jobs), 1)
    return [
        {"skill": skill, "job_count": count, "share_percent": round(count / total * 100, 1)}
        for skill, count in sorted(counts.items(), key=lambda item: (-item[1], item[0]))[:limit]
    ]


@router.post("/{job_id}/save", status_code=status.HTTP_201_CREATED)
def save_job(job_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    exists = db.scalar(select(SavedJob).where(SavedJob.user_id == user.id, SavedJob.job_id == job_id))
    if not exists:
        db.add(SavedJob(user_id=user.id, job_id=job_id))
        record_activity(db, user.id, "job_saved", entity_type="job", entity_id=job.id, summary=f"Saved {job.title}")
        db.commit()
    return {"saved": True, "job_id": job_id}


@router.delete("/{job_id}/save", status_code=status.HTTP_200_OK)
def unsave_job(job_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    saved = db.scalar(select(SavedJob).where(SavedJob.user_id == user.id, SavedJob.job_id == job_id))
    if saved:
        job = db.get(Job, job_id)
        db.delete(saved)
        if job:
            record_activity(db, user.id, "job_unsaved", entity_type="job", entity_id=job_id, summary=f"Removed {job.title} from saved jobs")
        db.commit()
    return {"saved": False, "job_id": job_id}


@router.get("/saved/me", response_model=list[JobOut])
def my_saved_jobs(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    stmt = (
        select(Job)
        .join(SavedJob, SavedJob.job_id == Job.id)
        .where(SavedJob.user_id == user.id)
        .order_by(SavedJob.created_at.desc())
    )
    return db.scalars(stmt).all()


@router.get("/{job_id}", response_model=JobOut)
def get_job_detail(job_id: int, db: Session = Depends(get_db)):
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    return job


@router.post("/{job_id}/view")
def track_job_view(job_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    record_activity(db, user.id, "job_view", entity_type="job", entity_id=job.id, summary=f"Viewed {job.title}")
    db.commit()
    return {"tracked": True, "job_id": job.id}


@router.delete("/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_job(job_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    db.delete(job)
    db.commit()
    return None
