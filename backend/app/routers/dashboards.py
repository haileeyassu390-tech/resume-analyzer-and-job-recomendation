"""Database-backed administrator analytics and candidate self-service dashboards."""
from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Job, Match, Resume, SavedJob, User, UserActivity
from ..security import get_current_user, require_admin

admin_router = APIRouter(prefix="/api/admin", tags=["admin analytics"])
candidate_router = APIRouter(prefix="/api/candidate", tags=["candidate dashboard"])


def _utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _iso(value: datetime | None) -> str | None:
    normalized = _utc(value)
    return normalized.isoformat() if normalized else None


def _profile_completion(user: User, resume: Resume | None) -> int:
    """Transparent profile readiness: identity 20%, resume 20%, skills 30%, education 30%."""
    score = 20 if user.full_name.strip() and user.email.strip() else 0
    if resume:
        score += 20
        if resume.skills:
            score += 30
        if resume.education:
            score += 30
    return score


def _candidate_records(db: Session) -> list[dict]:
    users = db.scalars(select(User).where(User.role == "candidate")).all()
    if not users:
        return []
    user_ids = [user.id for user in users]
    resume_rows = db.scalars(
        select(Resume).where(Resume.user_id.in_(user_ids)).order_by(Resume.created_at.desc(), Resume.id.desc())
    ).all()
    resumes_by_user: dict[int, list[Resume]] = defaultdict(list)
    for resume in resume_rows:
        resumes_by_user[resume.user_id].append(resume)

    result = []
    for user in users:
        resumes = resumes_by_user[user.id]
        latest = resumes[0] if resumes else None
        completion = _profile_completion(user, latest)
        analysis_score = min(len(resumes), 5) * 20
        performance_score = round(completion * 0.7 + analysis_score * 0.3)
        skills = sorted({str(skill) for skill in (latest.skills or [])}) if latest else []
        result.append({
            "id": user.id,
            "candidate_id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role,
            "created_at": _iso(user.created_at),
            "last_activity_at": _iso(user.last_activity_at),
            "profile_completion": completion,
            "profile_status": "complete" if completion >= 80 else "incomplete",
            "skills": skills,
            "skills_count": len(skills),
            "analysis_count": len(resumes),
            "completed_analyses": len(resumes),
            "latest_resume": latest,
            "performance_score": performance_score,
        })
    result.sort(
        key=lambda row: (
            -row["performance_score"],
            -row["profile_completion"],
            -row["analysis_count"],
            row["id"],
        )
    )
    for position, row in enumerate(result, start=1):
        row["rank"] = position
    return result


def _public_user(row: dict, active_days: int = 30) -> dict:
    cutoff = datetime.now(timezone.utc) - timedelta(days=active_days)
    last_activity = _utc(datetime.fromisoformat(row["last_activity_at"]) if row["last_activity_at"] else None)
    return {
        "id": row["id"],
        "full_name": row["full_name"],
        "email": row["email"],
        "role": row["role"],
        "created_at": row["created_at"],
        "last_activity_at": row["last_activity_at"],
        "account_status": "active" if last_activity and last_activity >= cutoff else "inactive",
        "profile_completion": row["profile_completion"],
        "profile_status": row["profile_status"],
        "analysis_count": row["analysis_count"],
        "skills_count": row["skills_count"],
    }


def _day_key(value: datetime, period: str) -> str:
    normalized = _utc(value)
    if period == "weekly":
        return (normalized.date() - timedelta(days=normalized.weekday())).isoformat()
    return normalized.strftime("%Y-%m")


def _date_range(period: str, now: datetime) -> tuple[datetime, list[datetime]]:
    if period == "weekly":
        current_monday = now.date() - timedelta(days=now.weekday())
        starts = [datetime.combine(current_monday - timedelta(weeks=i), time.min, timezone.utc) for i in range(7, -1, -1)]
        return starts[0], starts
    current_month = now.date().replace(day=1)
    starts = []
    year, month = current_month.year, current_month.month
    for offset in range(11, -1, -1):
        absolute = year * 12 + month - 1 - offset
        starts.append(datetime(absolute // 12, absolute % 12 + 1, 1, tzinfo=timezone.utc))
    return starts[0], starts


def _percent_change(current: int, previous: int) -> float | None:
    if previous == 0:
        return 0.0 if current == 0 else None
    return round((current - previous) / previous * 100, 1)


@admin_router.get("/overview")
def admin_overview(
    active_days: int = Query(30, ge=1, le=365),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    now = datetime.now(timezone.utc)
    active_cutoff = now - timedelta(days=active_days)
    current_period = now - timedelta(days=30)
    previous_period = current_period - timedelta(days=30)
    candidate_count = db.scalar(select(func.count(User.id)).where(User.role == "candidate")) or 0
    admin_count = db.scalar(select(func.count(User.id)).where(User.role == "admin")) or 0
    total_users = candidate_count + admin_count
    active_users = db.scalar(select(func.count(User.id)).where(User.last_activity_at >= active_cutoff)) or 0
    resume_count = db.scalar(select(func.count(Resume.id))) or 0
    match_count = db.scalar(select(func.count(Match.id))) or 0

    new_users = db.scalar(select(func.count(User.id)).where(User.created_at >= now - timedelta(days=7))) or 0
    current_registrations = db.scalar(select(func.count(User.id)).where(User.created_at >= current_period)) or 0
    previous_registrations = db.scalar(select(func.count(User.id)).where(User.created_at >= previous_period, User.created_at < current_period)) or 0
    current_resumes = db.scalar(select(func.count(Resume.id)).where(Resume.created_at >= current_period)) or 0
    previous_resumes = db.scalar(select(func.count(Resume.id)).where(Resume.created_at >= previous_period, Resume.created_at < current_period)) or 0
    current_matches = db.scalar(select(func.count(Match.id)).where(Match.updated_at >= current_period)) or 0
    previous_matches = db.scalar(select(func.count(Match.id)).where(Match.updated_at >= previous_period, Match.updated_at < current_period)) or 0

    return {
        "total_users": total_users,
        "total_candidates": candidate_count,
        "total_administrators": admin_count,
        "new_users": new_users,
        "active_users": active_users,
        "inactive_users": max(total_users - active_users, 0),
        "active_period_days": active_days,
        "uploaded_resumes": resume_count,
        "total_resume_analyses": resume_count,
        "total_job_recommendations": match_count,
        "changes_30d": {
            "registrations": _percent_change(current_registrations, previous_registrations),
            "resume_analyses": _percent_change(current_resumes, previous_resumes),
            "job_recommendations": _percent_change(current_matches, previous_matches),
        },
    }


@admin_router.get("/analytics")
def admin_analytics(
    period: Literal["weekly", "monthly"] = "weekly",
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    now = datetime.now(timezone.utc)
    start, starts = _date_range(period, now)
    keys = [_day_key(value, period) for value in starts]
    registrations: Counter = Counter()
    activity_users: dict[str, set[int]] = defaultdict(set)
    resumes: Counter = Counter()
    matches: Counter = Counter()

    for user in db.scalars(select(User).where(User.role == "candidate", User.created_at >= start)).all():
        registrations[_day_key(user.created_at, period)] += 1
    for event in db.scalars(select(UserActivity).where(UserActivity.created_at >= start)).all():
        activity_users[_day_key(event.created_at, period)].add(event.user_id)
    for resume in db.scalars(select(Resume).where(Resume.created_at >= start)).all():
        resumes[_day_key(resume.created_at, period)] += 1
    for match in db.scalars(select(Match).where(Match.updated_at >= start)).all():
        matches[_day_key(match.updated_at, period)] += 1

    labels = [value.strftime("%b %d") if period == "weekly" else value.strftime("%b %Y") for value in starts]
    top_candidates = _candidate_records(db)[:5]
    return {
        "period": period,
        "labels": labels,
        "registrations": [registrations[key] for key in keys],
        "active_users": [len(activity_users[key]) for key in keys],
        "resume_analyses": [resumes[key] for key in keys],
        "job_recommendations": [matches[key] for key in keys],
        "candidate_performance": [
            {"candidate_id": row["candidate_id"], "name": row["full_name"], "score": row["performance_score"]}
            for row in top_candidates
        ],
    }


@admin_router.get("/users/new")
def admin_new_users(
    query: str | None = Query(None, max_length=120),
    date_from: date | None = None,
    date_to: date | None = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    filters = []
    if query:
        search = f"%{query.strip()}%"
        filters.append((User.full_name.ilike(search)) | (User.email.ilike(search)))
    if date_from:
        filters.append(User.created_at >= datetime.combine(date_from, time.min, timezone.utc))
    if date_to:
        filters.append(User.created_at < datetime.combine(date_to + timedelta(days=1), time.min, timezone.utc))
    if date_from and date_to and date_to < date_from:
        raise HTTPException(status_code=422, detail="date_to must be on or after date_from")
    total = db.scalar(select(func.count(User.id)).where(*filters)) or 0
    users = db.scalars(select(User).where(*filters).order_by(User.created_at.desc()).offset(skip).limit(limit)).all()
    rollups = {row["id"]: row for row in _candidate_records(db)}
    items = []
    for user in users:
        row = rollups.get(user.id, {
            "id": user.id, "full_name": user.full_name, "email": user.email, "role": user.role,
            "created_at": _iso(user.created_at), "last_activity_at": _iso(user.last_activity_at),
            "profile_completion": 20 if user.full_name and user.email else 0,
            "profile_status": "incomplete", "analysis_count": 0, "skills_count": 0,
        })
        item = _public_user(row)
        item["account_status"] = "active" if user.last_activity_at and _utc(user.last_activity_at) >= datetime.now(timezone.utc) - timedelta(days=30) else "inactive"
        items.append(item)
    return {"items": items, "total": total, "skip": skip, "limit": limit}


@admin_router.get("/users/active")
def admin_active_users(
    active_days: int = Query(30, ge=1, le=365),
    query: str | None = Query(None, max_length=120),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    cutoff = datetime.now(timezone.utc) - timedelta(days=active_days)
    filters = [User.role == "candidate", User.last_activity_at >= cutoff]
    if query:
        search = f"%{query.strip()}%"
        filters.append((User.full_name.ilike(search)) | (User.email.ilike(search)))
    total = db.scalar(select(func.count(User.id)).where(*filters)) or 0
    users = db.scalars(select(User).where(*filters).order_by(User.last_activity_at.desc()).offset(skip).limit(limit)).all()
    rollups = {row["id"]: row for row in _candidate_records(db)}
    items = [_public_user(rollups[user.id], active_days=active_days) for user in users if user.id in rollups]
    activity_counts = dict(db.execute(
        select(UserActivity.user_id, func.count(UserActivity.id))
        .where(UserActivity.user_id.in_([user.id for user in users]), UserActivity.created_at >= cutoff)
        .group_by(UserActivity.user_id)
    ).all()) if users else {}
    for item in items:
        item["recent_activity_count"] = activity_counts.get(item["id"], 0)
    return {"items": items, "total": total, "active_days": active_days, "skip": skip, "limit": limit}


@admin_router.get("/top-performers")
def admin_top_performers(
    query: str | None = Query(None, max_length=120),
    skill: str | None = Query(None, max_length=80),
    profile_status: Literal["complete", "incomplete"] | None = None,
    limit: int = Query(10, ge=1, le=10),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    rows = _candidate_records(db)
    if query:
        needle = query.strip().casefold()
        rows = [row for row in rows if needle in row["full_name"].casefold() or needle in row["email"].casefold() or str(row["candidate_id"]) == needle]
    if skill:
        wanted = skill.strip().casefold()
        rows = [row for row in rows if any(wanted in candidate_skill.casefold() for candidate_skill in row["skills"])]
    if profile_status:
        rows = [row for row in rows if row["profile_status"] == profile_status]
    rows = rows[:limit]
    return {
        "ranking_method": "Performance score = 70% profile completion + 30% analysis activity (up to five completed analyses). Profile completion = 20% account identity, 20% analyzed resume, 30% identified skills, and 30% education. Protected characteristics are excluded; this is not an employment or selection measure.",
        "items": [{key: value for key, value in row.items() if key != "latest_resume" and key != "email"} for row in rows],
        "total_candidates": db.scalar(select(func.count(User.id)).where(User.role == "candidate")) or 0,
    }


@admin_router.get("/candidates/{candidate_id}")
def admin_candidate_profile(candidate_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    user = db.get(User, candidate_id)
    if not user or user.role != "candidate":
        raise HTTPException(status_code=404, detail="Candidate not found")
    row = next((candidate for candidate in _candidate_records(db) if candidate["id"] == candidate_id), None)
    if not row:
        raise HTTPException(status_code=404, detail="Candidate not found")
    resume = row["latest_resume"]
    return {
        "candidate_id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "created_at": row["created_at"],
        "last_activity_at": row["last_activity_at"],
        "profile_completion": row["profile_completion"],
        "profile_status": row["profile_status"],
        "performance_score": row["performance_score"],
        "rank": row["rank"],
        "analysis_count": row["analysis_count"],
        "skills": row["skills"],
        "education": resume.education or [] if resume else [],
        "latest_resume": {
            "id": resume.id,
            "filename": resume.filename,
            "created_at": _iso(resume.created_at),
            "ats_score": resume.ats_score,
        } if resume else None,
    }


def _require_candidate(user: User) -> User:
    if user.role != "candidate":
        raise HTTPException(status_code=403, detail="Candidate account required")
    return user


def _candidate_performance(db: Session, user: User) -> dict:
    rows = _candidate_records(db)
    row = next((item for item in rows if item["id"] == user.id), None)
    if row is None:
        return {"rank": None, "total_candidates": len(rows), "performance_score": 0, "profile_completion": 0}
    return {
        "rank": row["rank"],
        "total_candidates": len(rows),
        "performance_score": row["performance_score"],
        "profile_completion": row["profile_completion"],
        "analysis_count": row["analysis_count"],
        "ranking_method": "Performance score = 70% profile completion + 30% analysis activity (up to five completed analyses). Profile completion = 20% account identity, 20% analyzed resume, 30% identified skills, and 30% education. Protected characteristics are excluded; this is not an employment or selection measure.",
    }


def _candidate_activity(db: Session, user: User, limit: int = 10) -> list[dict]:
    events = db.scalars(
        select(UserActivity).where(
            UserActivity.user_id == user.id,
            UserActivity.activity_type != "authenticated_activity",
        ).order_by(UserActivity.created_at.desc()).limit(limit)
    ).all()
    event_resume_ids = {event.entity_id for event in events if event.entity_type == "resume" and event.activity_type == "resume_analyzed"}
    entries = [{
        "id": f"event-{event.id}", "type": event.activity_type, "summary": event.summary or event.activity_type.replace("_", " ").title(),
        "created_at": _iso(event.created_at), "entity_type": event.entity_type, "entity_id": event.entity_id,
    } for event in events]
    remaining = max(limit - len(entries), 0)
    if remaining:
        legacy_resumes = db.scalars(
            select(Resume).where(Resume.user_id == user.id).order_by(Resume.created_at.desc()).limit(limit)
        ).all()
        for resume in legacy_resumes:
            if resume.id not in event_resume_ids:
                entries.append({
                    "id": f"resume-{resume.id}", "type": "resume_analyzed", "summary": f"Analyzed {resume.filename}",
                    "created_at": _iso(resume.created_at), "entity_type": "resume", "entity_id": resume.id,
                })
    entries.sort(key=lambda item: item["created_at"] or "", reverse=True)
    return entries[:limit]


@candidate_router.get("/dashboard")
def candidate_dashboard(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _require_candidate(user)
    resumes = db.scalars(select(Resume).where(Resume.user_id == user.id).order_by(Resume.created_at.desc())).all()
    latest = resumes[0] if resumes else None
    saved_count = db.scalar(select(func.count(SavedJob.id)).where(SavedJob.user_id == user.id)) or 0
    match_count = db.scalar(
        select(func.count(Match.id)).join(Resume, Match.resume_id == Resume.id).where(Resume.user_id == user.id)
    ) or 0
    profile_completion = _profile_completion(user, latest)
    missing = []
    if not latest:
        missing.append("Upload a resume to start your profile")
    elif not latest.skills:
        missing.append("Add skills to your resume profile")
    if latest and not latest.education:
        missing.append("Add your education details")
    job_skills = Counter()
    for job in db.scalars(select(Job)).all():
        for skill in job.required_skills or []:
            job_skills[str(skill)] += 1
    existing_skills = {str(skill).casefold() for skill in (latest.skills or [])} if latest else set()
    suggested_skills = [skill for skill, _ in job_skills.most_common() if skill.casefold() not in existing_skills][:5]

    recent_matches = db.execute(
        select(Match, Job.title, Job.company)
        .join(Job, Match.job_id == Job.id)
        .join(Resume, Match.resume_id == Resume.id)
        .where(Resume.user_id == user.id)
        .order_by(Match.updated_at.desc())
        .limit(6)
    ).all()
    viewed_rows = db.execute(
        select(UserActivity, Job.title, Job.company)
        .join(Job, UserActivity.entity_id == Job.id)
        .where(UserActivity.user_id == user.id, UserActivity.activity_type == "job_view")
        .order_by(UserActivity.created_at.desc())
        .limit(6)
    ).all()
    saved_rows = db.execute(
        select(SavedJob, Job.title, Job.company)
        .join(Job, SavedJob.job_id == Job.id)
        .where(SavedJob.user_id == user.id)
        .order_by(SavedJob.created_at.desc())
        .limit(6)
    ).all()
    return {
        "profile_completion": profile_completion,
        "analysis_count": len(resumes),
        "identified_skills": len({str(skill) for skill in (latest.skills or [])}) if latest else 0,
        "saved_jobs_count": saved_count,
        "matching_activity_count": match_count,
        "latest_resume": {
            "id": latest.id,
            "filename": latest.filename,
            "created_at": _iso(latest.created_at),
            "ats_score": latest.ats_score,
            "skills": latest.skills or [],
        } if latest else None,
        "ranking": _candidate_performance(db, user),
        "profile_improvements": missing,
        "resume_tips": (latest.analysis or {}).get("suggestions", [])[:5] if latest else [],
        "suggested_skills": suggested_skills,
        "resume_history": [{
            "id": resume.id, "filename": resume.filename, "created_at": _iso(resume.created_at),
            "ats_score": resume.ats_score, "skills_count": len(resume.skills or []),
        } for resume in resumes[:6]],
        "recent_activity": _candidate_activity(db, user, 8),
        "recently_viewed_jobs": [{"id": event.entity_id, "title": title, "company": company, "viewed_at": _iso(event.created_at)} for event, title, company in viewed_rows],
        "saved_jobs": [{"id": saved.job_id, "title": title, "company": company, "saved_at": _iso(saved.created_at)} for saved, title, company in saved_rows],
        "recent_recommendations": [{"id": match.job_id, "title": title, "company": company, "score": match.score, "updated_at": _iso(match.updated_at)} for match, title, company in recent_matches],
    }


@candidate_router.get("/performance")
def candidate_performance(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _require_candidate(user)
    return _candidate_performance(db, user)


@candidate_router.get("/activity")
def candidate_activity(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _require_candidate(user)
    return {"items": _candidate_activity(db, user, skip + limit)[skip:], "skip": skip, "limit": limit}
