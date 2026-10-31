"""F-04 アクセス制御, F-05 会議体と参加者 (05 §0.3, API-05〜09, API-11; 04 T-05, T-06)."""

import datetime
import uuid
from collections.abc import Sequence

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.api.errors import ApiError
from app.models import Meeting, MeetingParticipant, User

# 05 §1 Q25: names in Japanese collation order (PostgreSQL's ICU collation).
JA = "ja-x-icu"


def forbidden() -> ApiError:
    """05 §0.3: a missing ID and a meeting the user is not in get the same answer."""
    return ApiError(403, "E-FORBIDDEN", "forbidden")


def _invalid(rule: str) -> ApiError:
    details = [{"field": "participantIds", "rule": rule}]
    return ApiError(400, "E-VALIDATION", "request validation failed", details)


def is_participant(session: Session, meeting_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    return session.get(MeetingParticipant, (meeting_id, user_id)) is not None


def parse_id(raw: str) -> uuid.UUID:
    """A malformed meeting ID is answered like any ID the user may not see (05 API-07)."""
    try:
        return uuid.UUID(raw)
    except ValueError:
        raise forbidden() from None


def meeting_for_participant(session: Session, raw_id: str, user: User) -> Meeting:
    """05 §0.3 参加者の判定 for the operations on a meeting's contents."""
    meeting_id = parse_id(raw_id)
    meeting = session.get(Meeting, meeting_id)
    if meeting is None or not is_participant(session, meeting_id, user.id):
        raise forbidden()
    return meeting


def list_users(session: Session) -> Sequence[User]:
    """API-05: everyone, inactive included, by name then id."""
    return session.scalars(select(User).order_by(User.name.collate(JA), User.id)).all()


def participants(session: Session, meeting_id: uuid.UUID) -> Sequence[User]:
    return session.scalars(
        select(User)
        .join(MeetingParticipant, MeetingParticipant.user_id == User.id)
        .where(MeetingParticipant.meeting_id == meeting_id)
        .order_by(User.name.collate(JA), User.id)
    ).all()


def my_meetings(session: Session, user: User) -> Sequence[tuple[Meeting, int]]:
    """API-06 steps 2–4: the meetings the user is in, with their participant count.
    The ToDo / open-item counts need T-10, which arrives in task 17."""
    mine = select(MeetingParticipant.meeting_id).where(MeetingParticipant.user_id == user.id)
    counts = (
        select(MeetingParticipant.meeting_id, func.count().label("n"))
        .group_by(MeetingParticipant.meeting_id)
        .subquery()
    )
    rows = session.execute(
        select(Meeting, counts.c.n)
        .join(counts, counts.c.meeting_id == Meeting.id)
        .where(Meeting.id.in_(mine))
        .order_by(Meeting.name.collate(JA), Meeting.created_at)
    ).all()
    return [(meeting, n) for meeting, n in rows]


def all_meetings(session: Session) -> Sequence[Meeting]:
    """API-11: every meeting, by name; nothing about its contents is read."""
    return session.scalars(
        select(Meeting).order_by(Meeting.name.collate(JA), Meeting.created_at)
    ).all()


def _check_users(session: Session, ids: Sequence[uuid.UUID], kept: set[uuid.UUID]) -> None:
    """R-05-3: every ID is a user; every user not already kept must be active."""
    found = {u.id: u for u in session.scalars(select(User).where(User.id.in_(ids)))}
    if len(found) != len(set(ids)):
        raise _invalid("unknown_user")
    if any(not found[i].is_active and i not in kept for i in ids):
        raise _invalid("inactive_user")


def create_meeting(
    session: Session, name: str, participant_ids: Sequence[uuid.UUID], now: datetime.datetime
) -> Meeting:
    """API-08 steps 2–3 (the caller has checked the role)."""
    _check_users(session, participant_ids, kept=set())
    meeting = Meeting(name=name, created_at=now, updated_at=now)
    session.add(meeting)
    session.flush()
    session.add_all(
        MeetingParticipant(meeting_id=meeting.id, user_id=i, created_at=now)
        for i in participant_ids
    )
    session.commit()
    return meeting


def replace_participants(
    session: Session,
    user: User,
    raw_id: str,
    participant_ids: Sequence[uuid.UUID],
    now: datetime.datetime,
) -> Meeting:
    """API-09 steps 1 (the meeting part) to 6. A PM manages only the meetings they are in; a
    system administrator any meeting (R-05-4)."""
    meeting_id = parse_id(raw_id)
    meeting = session.get(Meeting, meeting_id)
    if meeting is None or (not user.is_admin and not is_participant(session, meeting_id, user.id)):
        raise forbidden()
    current = set(
        session.scalars(
            select(MeetingParticipant.user_id).where(MeetingParticipant.meeting_id == meeting_id)
        )
    )
    _check_users(session, participant_ids, kept=current)
    # Step 4, E-PARTICIPANT-HAS-OPEN-TODOS, needs the items table (T-10): added in task 17.
    # Step 6. The same set (step 5) deletes and adds nothing, so no row changes (Q27).
    wanted = set(participant_ids)
    session.execute(
        delete(MeetingParticipant).where(
            MeetingParticipant.meeting_id == meeting_id,
            MeetingParticipant.user_id.in_(current - wanted),
        )
    )
    session.add_all(
        MeetingParticipant(meeting_id=meeting_id, user_id=i, created_at=now)
        for i in wanted - current
    )
    session.commit()
    return meeting
