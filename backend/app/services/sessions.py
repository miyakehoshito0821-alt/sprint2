"""Reading sessions (05 API-12, API-13, API-21, API-23; 04 T-07, T-08, T-09, T-10, T-11)."""

import datetime
import uuid
from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Candidate,
    ExcludedCandidate,
    Item,
    MeetingSession,
    SessionParticipant,
    User,
)
from app.services.meetings import JA, forbidden, is_participant


def session_for_participant(session: Session, raw_id: str, user: User) -> MeetingSession:
    """05 §0.3 参加者の判定 through the session's meeting: a missing or malformed session ID and a
    meeting the user is not in get the same 403 (R-22-1)."""
    try:
        session_id = uuid.UUID(raw_id)
    except ValueError:
        raise forbidden() from None
    found = session.get(MeetingSession, session_id)
    if found is None or not is_participant(session, found.meeting_id, user.id):
        raise forbidden()
    return found


def list_sessions(session: Session, meeting_id: uuid.UUID) -> Sequence[MeetingSession]:
    """API-12 step 2: newest first — held_on, then created_at and id (03 S-05.E-31)."""
    return session.scalars(
        select(MeetingSession)
        .where(MeetingSession.meeting_id == meeting_id)
        .order_by(
            MeetingSession.held_on.desc(),
            MeetingSession.created_at.desc(),
            MeetingSession.id.desc(),
        )
    ).all()


def attendees(session: Session, session_id: uuid.UUID) -> Sequence[User]:
    """API-13 step 3: the session's participants (T-08) by name."""
    return session.scalars(
        select(User)
        .join(SessionParticipant, SessionParticipant.user_id == User.id)
        .where(SessionParticipant.session_id == session_id)
        .order_by(User.name.collate(JA), User.id)
    ).all()


def candidates(session: Session, session_id: uuid.UUID) -> Sequence[Candidate]:
    """API-13 step 3: a draft's saved candidates (T-09) by position."""
    return session.scalars(
        select(Candidate).where(Candidate.session_id == session_id).order_by(Candidate.position)
    ).all()


def excluded_candidates(session: Session, session_id: uuid.UUID) -> Sequence[ExcludedCandidate]:
    """API-21 step 2, in the order they were excluded."""
    return session.scalars(
        select(ExcludedCandidate)
        .where(ExcludedCandidate.session_id == session_id)
        .order_by(ExcludedCandidate.excluded_at, ExcludedCandidate.id)
    ).all()


def session_items(session: Session, session_id: uuid.UUID) -> Sequence[Item]:
    """API-23 step 2: the items first confirmed in this session, by position. A carried-over ToDo
    shows only in its first session (R-15-3)."""
    return session.scalars(
        select(Item).where(Item.session_id == session_id).order_by(Item.position)
    ).all()


def users_by_id(session: Session, ids: set[uuid.UUID | None]) -> dict[uuid.UUID, User]:
    wanted = [i for i in ids if i is not None]
    return {u.id: u for u in session.scalars(select(User).where(User.id.in_(wanted)))}


def is_overdue(item: Item, today: datetime.date) -> bool:
    """04 T-10 期限切れ: an open ToDo due before today (Asia/Tokyo). False for other kinds."""
    return (
        item.kind == "todo"
        and item.progress != "done"
        and item.due_on is not None
        and item.due_on < today
    )
