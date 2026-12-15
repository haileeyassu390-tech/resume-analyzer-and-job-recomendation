"""Registration and login endpoints."""
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
import hashlib
import logging
import smtplib

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, EmailStr
import jwt
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Job, Resume, User
from ..schemas import PasswordResetConfirm, Token, UserCreate, UserOut
from ..security import create_access_token, get_current_user, hash_password, verify_password
from ..config import settings
from ..services.activity import record_activity

router = APIRouter(prefix="/api/auth", tags=["auth"])
public_router = APIRouter(prefix="/api/public", tags=["public"])
logger = logging.getLogger(__name__)


class PasswordResetRequest(BaseModel):
    email: EmailStr


def _password_marker(password_hash: str) -> str:
    return hashlib.sha256(password_hash.encode("utf-8")).hexdigest()


def _send_reset_email(email: str, link: str) -> None:
    if not settings.smtp_host or not settings.smtp_from_email:
        raise RuntimeError("Password recovery email is not configured")
    message = EmailMessage()
    message["Subject"] = "Reset your HAJOBEMA password"
    message["From"] = settings.smtp_from_email
    message["To"] = email
    message.set_content(f"Use this secure link to reset your HAJOBEMA password. It expires in 20 minutes.\n\n{link}\n\nIf you did not request this, you can ignore this message.")
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
        smtp.ehlo()
        if settings.smtp_starttls:
            smtp.starttls()
            smtp.ehlo()
        if settings.smtp_username:
            smtp.login(settings.smtp_username, settings.smtp_password or "")
        smtp.send_message(message)


@public_router.get("/stats")
def public_stats(db: Session = Depends(get_db)):
    return {
        "open_jobs": db.scalar(select(func.count(Job.id))) or 0,
        "candidates": db.scalar(select(func.count(User.id)).where(User.role == "candidate")) or 0,
        "resume_analyses": db.scalar(select(func.count(Resume.id))) or 0,
    }


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(payload: UserCreate, db: Session = Depends(get_db)):
    existing = db.scalar(select(User).where(User.email == payload.email.lower()))
    if existing:
        raise HTTPException(status_code=409, detail="Email already registered")
    user = User(
        full_name=payload.full_name,
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        role="candidate",
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.post("/password-reset/request", status_code=status.HTTP_202_ACCEPTED)
def request_password_reset(payload: PasswordResetRequest, db: Session = Depends(get_db)):
    generic = {"message": "If an account exists for that address, password reset instructions have been sent."}
    if not settings.smtp_host or not settings.smtp_from_email:
        raise HTTPException(status_code=503, detail="Password recovery email is not configured. Please contact the HAJOBEMA support team.")
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if user is None:
        return generic
    token = jwt.encode({
        "sub": str(user.id),
        "purpose": "password_reset",
        "pwd": _password_marker(user.password_hash),
        "exp": datetime.now(timezone.utc) + timedelta(minutes=20),
    }, settings.secret_key, algorithm=settings.algorithm)
    link = f"{settings.public_app_url.rstrip('/')}/forgot-password?token={token}"
    try:
        _send_reset_email(user.email, link)
    except (OSError, smtplib.SMTPException, RuntimeError) as exc:
        logger.warning("Unable to send password reset email: %s", exc)
    return generic


@router.post("/password-reset/confirm")
def confirm_password_reset(payload: PasswordResetConfirm, db: Session = Depends(get_db)):
    try:
        claims = jwt.decode(payload.token, settings.secret_key, algorithms=[settings.algorithm])
        if claims.get("purpose") != "password_reset":
            raise ValueError("Wrong token purpose")
        user = db.get(User, int(claims["sub"]))
    except Exception as exc:
        raise HTTPException(status_code=400, detail="This password reset link is invalid or has expired.") from exc
    if user is None or claims.get("pwd") != _password_marker(user.password_hash):
        raise HTTPException(status_code=400, detail="This password reset link is invalid or has expired.")
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"message": "Your password has been reset. You can now sign in."}


@router.post("/login", response_model=Token)
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == form.username.lower()))
    if not user or not verify_password(form.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    user.last_activity_at = datetime.now(timezone.utc)
    record_activity(db, user.id, "login", summary="Signed in")
    db.commit()
    token_str = create_access_token(str(user.id))
    return Token(
        access_token=token_str,
        token_type="bearer",
        user=UserOut.model_validate(user),
    )


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user
