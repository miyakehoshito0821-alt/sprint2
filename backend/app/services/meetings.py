"""F-04 アクセス制御, F-05 会議体と参加者, F-24 会議体の終了
(05 §0.3, API-05〜11; 04 T-05, T-06)."""

import datetime
import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy import and_, delete, func, select
from sqlalchemy.orm import Session

from app.api.errors import ApiError
from app.clock import today_in_tokyo
from app.models import Item, Meeting, MeetingParticipant, User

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


# 04 T-10 表示に使う計算値: 未完了 is a ToDo not done.
OPEN_TODO = and_(Item.kind == "todo", Item.progress != "done")


@dataclass(frozen=True)
class MeetingCounts:
    meeting: Meeting
    participants: int
    open_todos: int
    overdue_todos: int
    unresolved_open_items: int


def my_meetings(session: Session, user: User, now: datetime.datetime) -> list[MeetingCounts]:
    """API-06 steps 2–4: the meetings the user is in, with the counts for their cards, in one
    query (Q20). Overdue is due before today in Asia/Tokyo (R-14-2)."""
    mine = select(MeetingParticipant.meeting_id).where(MeetingParticipant.user_id == user.id)
    people = (
        select(MeetingParticipant.meeting_id, func.count().label("n"))
        .group_by(MeetingParticipant.meeting_id)
        .subquery()
    )
    items = (
        select(
            Item.meeting_id,
            func.count().filter(OPEN_TODO).label("open_todos"),
            func.count().filter(OPEN_TODO, Item.due_on < today_in_tokyo(now)).label("overdue"),
            func.count().filter(Item.kind == "open", Item.resolved.is_(False)).label("unresolved"),
        )
        .group_by(Item.meeting_id)
        .subquery()
    )
    rows = session.execute(
        select(
            Meeting,
            people.c.n,
            func.coalesce(items.c.open_todos, 0),
            func.coalesce(items.c.overdue, 0),
            func.coalesce(items.c.unresolved, 0),
        )
        .join(people, people.c.meeting_id == Meeting.id)
        .outerjoin(items, items.c.meeting_id == Meeting.id)
        .where(Meeting.id.in_(mine))
        .order_by(Meeting.name.collate(JA), Meeting.created_at)
    )
    return [MeetingCounts(*row) for row in rows]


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


def _check_no_open_todos(session: Session, meeting_id: uuid.UUID, removed: set[uuid.UUID]) -> None:
    """API-09 step 4 (R-04-3, R-04-4): nobody who is assigned an open ToDo of the meeting may be
    removed. The details give each person's count, never the ToDo items themselves."""
    if not removed:
        return
    rows = session.execute(
        select(User.id, User.name, func.count())
        .join(Item, Item.assignee_id == User.id)
        .where(Item.meeting_id == meeting_id, OPEN_TODO, User.id.in_(removed))
        .group_by(User.id, User.name)
        .order_by(User.name.collate(JA), User.id)
    )
    details = [{"userId": str(i), "name": name, "openTodoCount": n} for i, name, n in rows]
    if details:
        raise ApiError(
            409,
            "E-PARTICIPANT-HAS-OPEN-TODOS",
            "a removed participant has open ToDo items",
            details,
        )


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
    wanted = set(participant_ids)
    _check_no_open_todos(session, meeting_id, current - wanted)
    # Step 6. The same set (step 5) deletes and adds nothing, so no row changes (Q27).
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


def end_meeting(session: Session, user: User, raw_id: str, now: datetime.datetime) -> Meeting:
    """API-10 steps 1 (the meeting part) to 4. A PM ends only the meetings they are in; a system
    administrator any meeting (R-24-1, like API-09). The row is locked so that two ends at once
    leave the first one's ended_at and ended_by; an ended meeting is left as it is (Q27)."""
    meeting_id = parse_id(raw_id)
    meeting = session.get(Meeting, meeting_id, with_for_update=True)
    if meeting is None or (not user.is_admin and not is_participant(session, meeting_id, user.id)):
        raise forbidden()
    if meeting.ended_at is None:
        meeting.ended_at = now
        meeting.ended_by = user.id
        meeting.updated_at = now
        session.commit()
    return meeting
