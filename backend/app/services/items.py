"""Confirmed items: a meeting's ToDo and open items, my ToDo items, and updating an item
(05 API-22, API-24, API-25; 04 T-10). Items are few (04 §1: thousands at most), so they are put
in order here rather than in SQL, which keeps the order rules in one testable place (TC-U-19)."""

import datetime
import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.errors import ApiError
from app.models import Item, Meeting, MeetingParticipant, MeetingSession, User
from app.services.meetings import forbidden, is_participant

# A session's place in its meeting's order: (held_on, created_at, id) (04 T-07, R-15-2).
Origin = tuple[datetime.date, datetime.datetime, uuid.UUID]


def todo_order(due_on: datetime.date | None, origin: Origin, position: int) -> tuple[Any, ...]:
    """R-13-2, Q25 (API-24): by due date, no due date last; the same due date by the origin
    session, oldest first, then by position."""
    return (due_on is None, due_on or datetime.date.max, origin, position)


def meeting_todo_order(
    due_on: datetime.date | None, carryover_count: int, origin: Origin, position: int
) -> tuple[Any, ...]:
    """R-15-7 (Scope 2), 05 API-22 step 3 (F-26): as todo_order, but within the same due date the
    most carried over first, then by the origin session, oldest first, then by position."""
    return (due_on is None, due_on or datetime.date.max, -carryover_count, origin, position)


def open_order(origin: Origin, position: int) -> tuple[Any, ...]:
    """Q25: open items by the origin session, oldest first, then by position."""
    return (origin, position)


ORIGIN = (MeetingSession.held_on, MeetingSession.created_at, MeetingSession.id)


@dataclass(frozen=True)
class MeetingItems:
    todos: list[Item]
    opens: list[Item]
    latest_confirmed: MeetingSession | None


def meeting_items(session: Session, meeting_id: uuid.UUID) -> MeetingItems:
    """API-22 steps 2–5: every ToDo (done included) and open item (resolved included), no
    decisions; and the latest confirmed session, which bounds the review list (R-15-8)."""
    rows = [
        (item, (held_on, created_at, origin_id))
        for item, held_on, created_at, origin_id in session.execute(
            select(Item, *ORIGIN)
            .join(MeetingSession, MeetingSession.id == Item.session_id)
            .where(Item.meeting_id == meeting_id, Item.kind.in_(["todo", "open"]))
        )
    ]
    todos = sorted(
        (r for r in rows if r[0].kind == "todo"),
        key=lambda r: meeting_todo_order(r[0].due_on, r[0].carryover_count, r[1], r[0].position),
    )
    opens = sorted(
        (r for r in rows if r[0].kind == "open"), key=lambda r: open_order(r[1], r[0].position)
    )
    latest = session.scalars(
        select(MeetingSession)
        .where(MeetingSession.meeting_id == meeting_id, MeetingSession.status == "confirmed")
        .order_by(
            MeetingSession.held_on.desc(),
            MeetingSession.created_at.desc(),
            MeetingSession.id.desc(),
        )
        .limit(1)
    ).first()
    return MeetingItems([t for t, _ in todos], [o for o, _ in opens], latest)


def my_todos(session: Session, user: User) -> list[tuple[Item, str]]:
    """API-24 steps 2–3: my open ToDo items in the meetings I take part in, ended ones included
    (R-13-1, R-24-3), with the meeting's name."""
    mine = select(MeetingParticipant.meeting_id).where(MeetingParticipant.user_id == user.id)
    rows = session.execute(
        select(Item, Meeting.name, *ORIGIN)
        .join(Meeting, Meeting.id == Item.meeting_id)
        .join(MeetingSession, MeetingSession.id == Item.session_id)
        .where(
            Item.kind == "todo",
            Item.assignee_id == user.id,
            Item.progress != "done",
            Item.meeting_id.in_(mine),
        )
    ).all()
    ordered = sorted(rows, key=lambda r: todo_order(r[0].due_on, (r[2], r[3], r[4]), r[0].position))
    return [(r[0], r[1]) for r in ordered]


def item_for_participant(session: Session, raw_id: str, user: User) -> Item:
    """05 §0.3 参加者の判定 through the item's meeting (API-25 step 1)."""
    try:
        item_id = uuid.UUID(raw_id)
    except ValueError:
        raise forbidden() from None
    item = session.get(Item, item_id)
    if item is None or not is_participant(session, item.meeting_id, user.id):
        raise forbidden()
    return item


# 05 API-25: which fields apply to which kind. content is Scope 2 (not_editable in Scope 1).
APPLICABLE = {
    "todo": {"content", "assignee_id", "due_on", "progress"},
    "open": {"content", "resolved"},
    "decision": {"content"},
}
FIELD_NAMES = {
    "content": "content",
    "assignee_id": "assigneeId",
    "due_on": "dueOn",
    "progress": "progress",
    "resolved": "resolved",
}


def update_errors(
    item: Item, changes: dict[str, Any], members: dict[uuid.UUID, bool]
) -> list[dict[str, Any]]:
    """API-25 step 2. `members` maps each participant of the item's meeting to whether they are
    active. The content's length and blankness are checked by the body (app/api/items.py)."""
    if not changes:
        return [{"field": "", "rule": "empty_update"}]
    errors: list[dict[str, Any]] = []
    for name, value in changes.items():
        field = FIELD_NAMES[name]
        if name not in APPLICABLE[item.kind]:
            errors.append({"field": field, "rule": "not_applicable"})
        elif value is None and name == "content":
            errors.append({"field": field, "rule": "required"})  # R-20-4
        elif value is None and name in ("progress", "resolved"):
            errors.append({"field": field, "rule": "format"})  # these are never empty
        elif name == "assignee_id":
            # R-12-3: a ToDo always has an assignee, an active participant of its meeting.
            if value is None:
                errors.append({"field": field, "rule": "required"})
            elif value not in members:
                errors.append({"field": field, "rule": "not_participant"})
            elif not members[value]:
                errors.append({"field": field, "rule": "inactive_user"})
    return errors


def update_item(
    session: Session,
    user: User,
    item: Item,
    changes: dict[str, Any],
    now: datetime.datetime,
) -> Item:
    """API-25 steps 2–4 (the caller has checked that the user takes part). Allowed in an ended
    meeting too (R-12-4); carryover_count is left as it is (R-26-6)."""
    members = dict(
        session.execute(
            select(User.id, User.is_active)
            .join(MeetingParticipant, MeetingParticipant.user_id == User.id)
            .where(MeetingParticipant.meeting_id == item.meeting_id)
        ).all()
    )
    errors = update_errors(item, changes, members)
    if errors:
        raise ApiError(400, "E-VALIDATION", "request validation failed", errors)
    # Step 3 (Q27): the same values change nothing, not even the last update.
    if all(getattr(item, name) == value for name, value in changes.items()):
        return item
    for name, value in changes.items():
        setattr(item, name, value)
    item.updated_by = user.id
    item.updated_at = now
    session.commit()
    return item
