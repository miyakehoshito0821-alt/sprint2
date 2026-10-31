"""F-07 AI 抽出 (05 API-17, §5). Nothing is read from or written to T-07〜T-11: the candidates go
back to the screen only (R-07-7, R-07-8)."""

import datetime
import logging
import uuid
from collections import defaultdict
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.client import AiDisabled, AiFailed, AiTimeout, Extractor
from app.ai.schema import ExtractedItem, ExtractionResult
from app.api.errors import ApiError
from app.models import Meeting, MeetingParticipant, User, UserCallName
from app.services.matching import Person, due_date, match_assignee
from app.services.settings import ai_extraction

logger = logging.getLogger(__name__)

OPERATION = "extract"
MAX_CONTENT = 2000
MAX_CANDIDATES = 300


@dataclass(frozen=True)
class Candidate:
    """05 §3 ExtractedCandidate; source is always "ai"."""

    kind: str
    content: str
    assignee_id: uuid.UUID | None
    due_on: datetime.date | None
    ai_assignee_unconfirmed: bool
    ai_due_unconfirmed: bool


def active_participants(session: Session, meeting_id: uuid.UUID) -> list[Person]:
    """05 §5.3 担当者の照合 step 1: the meeting's active participants with their call names."""
    users = session.scalars(
        select(User)
        .join(MeetingParticipant, MeetingParticipant.user_id == User.id)
        .where(MeetingParticipant.meeting_id == meeting_id, User.is_active)
    ).all()
    call_names: dict[uuid.UUID, list[str]] = defaultdict(list)
    rows = session.execute(
        select(UserCallName.user_id, UserCallName.call_name).where(
            UserCallName.user_id.in_([u.id for u in users])
        )
    )
    for user_id, call_name in rows:
        call_names[user_id].append(call_name)
    return [Person(u.id, u.name, call_names[u.id]) for u in users]


def to_candidates(
    result: ExtractionResult, people: list[Person], held_on: datetime.date
) -> list[Candidate]:
    """05 API-17 steps 6–7: match and compute, mark what was estimated (R-07-4), trim the
    content to 2,000 code points, drop blank candidates, keep at most 300."""
    candidates = []
    for item in result.items:
        content = item.content.strip()[:MAX_CONTENT]
        if content:
            candidates.append(_candidate(item, content, people, held_on))
    return candidates[:MAX_CANDIDATES]


def _candidate(
    item: ExtractedItem, content: str, people: list[Person], held_on: datetime.date
) -> Candidate:
    if item.kind != "todo":
        return Candidate(item.kind, content, None, None, False, False)
    assignee = match_assignee(item.assignee_mention, item.accepting_speaker, people)
    due = due_date(item.due, held_on)
    return Candidate(item.kind, content, assignee, due, assignee is not None, due is not None)


def _failed(user_id: uuid.UUID, status: int, code: str, reason: str) -> ApiError:
    # 05 §0.9: time, user, operation and code. The raw text is never logged (N-09).
    logger.warning(
        "AI extraction failed: %s",
        reason,
        extra={"user": str(user_id), "operation": OPERATION, "code": code},
    )
    return ApiError(status, code, reason)


def extract(
    session: Session,
    user: User,
    meeting_id: uuid.UUID,
    held_on: datetime.date,
    raw_text: str,
    extractor: Extractor | None,
) -> list[Candidate]:
    """05 API-17 steps 2–7. The caller has checked that the user takes part (step 1)."""
    meeting = session.get_one(Meeting, meeting_id)
    if meeting.ended_at is not None:
        raise ApiError(409, "E-MEETING-ENDED", "the meeting has ended")  # R-06-6
    # Step 3 (R-07-1): the setting is off, or no API key is registered.
    if not ai_extraction(session).ai_extraction_enabled or extractor is None:
        raise ApiError(409, "E-AI-DISABLED", "AI extraction is disabled")
    people = active_participants(session, meeting_id)
    user_id = user.id
    # Step 5. Nothing is written, so no transaction is held open over the call (up to 115 s).
    session.rollback()
    try:
        result = extractor(held_on, raw_text)
    except AiTimeout:
        raise _failed(
            user_id, 504, "E-AI-TIMEOUT", "the AI service did not answer in time"
        ) from None
    except AiDisabled:
        raise ApiError(409, "E-AI-DISABLED", "AI extraction is disabled") from None
    except AiFailed as exc:
        raise _failed(user_id, 502, "E-AI-FAILED", f"the AI service failed ({exc})") from None
    return to_candidates(result, people, held_on)
