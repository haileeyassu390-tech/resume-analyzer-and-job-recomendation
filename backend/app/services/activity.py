"""Small helpers for recording privacy-scoped product activity."""
from sqlalchemy.orm import Session

from ..models import UserActivity


def record_activity(
    db: Session,
    user_id: int,
    activity_type: str,
    *,
    entity_type: str | None = None,
    entity_id: int | None = None,
    summary: str | None = None,
    quantity: int = 1,
) -> None:
    db.add(UserActivity(
        user_id=user_id,
        activity_type=activity_type,
        entity_type=entity_type,
        entity_id=entity_id,
        summary=summary[:240] if summary else None,
        quantity=max(1, quantity),
    ))
