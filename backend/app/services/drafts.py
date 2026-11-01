"""F-19 下書き (Scope 2): create a draft session, delete it (05 API-14, API-19; 04 T-07, T-08,
T-09)."""

import datetime
import uuid

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.errors import ApiError
from app.models import Meeting, MeetingParticipant, MeetingSession, SessionParticipant, User
from app.schemas.sessions import CreateSession


def session_confirmed() -> ApiError:
    # 05 §0.8: a draft operation on a confirmed session (R-11-7, R-19-2)
    return ApiError(409, "E-SESSION-CONFIRMED", "the session is confirmed")


def already_created() -> ApiError:
    details = [{"field": "sessionId", "rule": "exists"}]  # 05 §0.8
    return ApiError(409, "E-ALREADY-CREATED", "the session already exists", details)


def _participant_ids(session: Session, meeting_id: uuid.UUID) -> set[uuid.UUID]:
    rows = session.scalars(
        select(MeetingParticipant.user_id).where(MeetingParticipant.meeting_id == meeting_id)
    )
    return set(rows)


def create_draft(
    session: Session, user: User, meeting: Meeting, body: CreateSession, now: datetime.datetime
) -> uuid.UUID:
    """05 API-14 steps 2–5. The caller has checked that the user takes part (step 1)."""
    if meeting.ended_at is not None:
        raise ApiError(409, "E-MEETING-ENDED", "the meeting has ended")  # R-06-6
    if session.get(MeetingSession, body.session_id) is not None:
        raise already_created()
    if not set(body.participant_ids) <= _participant_ids(session, meeting.id):
        details = [{"field": "participantIds", "rule": "not_participant"}]  # R-06-2
        raise ApiError(400, "E-VALIDATION", "request validation failed", details)

    draft = MeetingSession(
        id=body.session_id,
        meeting_id=meeting.id,
        held_on=body.held_on,
        status="draft",
        raw_text=body.raw_text,
        created_by=user.id,
        created_at=now,
        updated_by=user.id,
        updated_at=now,
    )
    session.add(draft)
    try:
        session.flush()
    except IntegrityError:
        # The same request sent twice at once: the other one created the row first.
        session.rollback()
        raise already_created() from None
    session.add_all(
        SessionParticipant(session_id=draft.id, user_id=i, created_at=now)
        for i in body.participant_ids
    )
    session.commit()
    return draft.id


def delete_draft(session: Session, draft: MeetingSession) -> None:
    """05 API-19 steps 2–3. T-08 and T-09 go with it (ON DELETE CASCADE, 04 Q24)."""
    if draft.status == "confirmed":
        raise session_confirmed()
    session.delete(draft)
    session.commit()
