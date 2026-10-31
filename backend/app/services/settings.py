"""F-08 AI 抽出の設定 (API-15, API-16; 04 T-04, the single row id = 1)."""

import datetime

from sqlalchemy.orm import Session

from app.models import SystemSettings, User


def ai_extraction(session: Session) -> SystemSettings:
    settings = session.get(SystemSettings, 1)
    if settings is None:
        raise RuntimeError("system_settings has no row; run the migrations (04 §5)")
    return settings


def set_ai_extraction(
    session: Session, user: User, enabled: bool, now: datetime.datetime
) -> SystemSettings:
    """API-16 steps 2–3 (the caller has checked the role). The same value changes nothing (Q27).
    Whether sending raw text outside is allowed (R-08-3) is not judged by the system."""
    settings = ai_extraction(session)
    if settings.ai_extraction_enabled != enabled:
        settings.ai_extraction_enabled = enabled
        settings.updated_by = user.id
        settings.updated_at = now
        session.commit()
    return settings
