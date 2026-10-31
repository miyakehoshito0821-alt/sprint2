"""The Item shape of 05 §3, shared by the operations that return items (API-23 now; API-22,
API-24 and API-25 in task 22). carryoverCount is Scope 2 (F-26) and is added then (05 §0.1)."""

import datetime
import uuid
from collections.abc import Sequence
from typing import Literal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.meetings import UserRef
from app.clock import today_in_tokyo
from app.models import Item as ItemRow
from app.models import MeetingSession
from app.schemas.base import ApiModel, UtcDatetime
from app.schemas.sessions import Kind
from app.services.sessions import is_overdue, users_by_id


class Item(ApiModel):
    id: uuid.UUID
    meeting_id: uuid.UUID
    session_id: uuid.UUID
    origin_held_on: datetime.date
    kind: Kind
    content: str
    assignee: UserRef | None
    due_on: datetime.date | None
    progress: Literal["todo", "doing", "done"] | None
    resolved: bool | None
    is_overdue: bool
    position: int
    updated_by: UserRef
    updated_at: UtcDatetime


def items_out(session: Session, rows: Sequence[ItemRow], now: datetime.datetime) -> list[Item]:
    """05 §3: originHeldOn is the held_on of the item's first session; assignee and updatedBy
    come from T-01, an inactive assignee included (R-00-4)."""
    users = users_by_id(session, {r.assignee_id for r in rows} | {r.updated_by for r in rows})
    origins = dict(
        session.execute(
            select(MeetingSession.id, MeetingSession.held_on).where(
                MeetingSession.id.in_({r.session_id for r in rows})
            )
        ).all()
    )
    today = today_in_tokyo(now)
    return [
        Item(
            id=r.id,
            meeting_id=r.meeting_id,
            session_id=r.session_id,
            origin_held_on=origins[r.session_id],
            kind=r.kind,
            content=r.content,
            assignee=UserRef.of(users[r.assignee_id]) if r.assignee_id else None,
            due_on=r.due_on,
            progress=r.progress,
            resolved=r.resolved,
            is_overdue=is_overdue(r, today),
            position=r.position,
            updated_by=UserRef.of(users[r.updated_by]),
            updated_at=r.updated_at,
        )
        for r in rows
    ]
