"""API-22 会議体の項目の一覧, API-24 自分の ToDo の一覧, API-25 項目の更新, and the Item shape of
05 §3 that they share with API-23. carryoverCount (F-26) and API-25's content (F-20) are Scope 2
and are added then (05 §0.1)."""

import datetime
import uuid
from collections.abc import Sequence
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Path
from pydantic import ConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import current_user, require_csrf_header
from app.api.meetings import FORBIDDEN, MeetingId, UserRef
from app.clock import Clock, get_clock, today_in_tokyo
from app.db import get_session
from app.models import Item as ItemRow
from app.models import Meeting, MeetingSession, User
from app.schemas.base import ApiModel, UtcDatetime
from app.schemas.sessions import Kind
from app.services import items as service
from app.services import meetings as meetings_service
from app.services.sessions import is_overdue, users_by_id

router = APIRouter(prefix="/api/v1")

Progress = Literal["todo", "doing", "done"]
# Kept as text: a malformed ID is E-FORBIDDEN like any item the user may not see (05 §0.3).
ItemId = Annotated[str, Path(alias="itemId")]


class Item(ApiModel):
    id: uuid.UUID
    meeting_id: uuid.UUID
    session_id: uuid.UUID
    origin_held_on: datetime.date
    kind: Kind
    content: str
    assignee: UserRef | None
    due_on: datetime.date | None
    progress: Progress | None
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


class SessionRef(ApiModel):
    id: uuid.UUID
    held_on: datetime.date


class MeetingItemsResponse(ApiModel):
    todos: list[Item]
    opens: list[Item]
    latest_confirmed_session: SessionRef | None
    today: datetime.date


class MyTodo(Item):
    meeting_name: str


class MyTodosResponse(ApiModel):
    todos: list[MyTodo]
    today: datetime.date


class ItemUpdate(ApiModel):
    """API-25: only the fields sent are changed. A Scope 2 field (content) is not documented but
    is answered with not_editable, so extra keys are kept for the check."""

    model_config = ConfigDict(**ApiModel.model_config, extra="allow")

    assignee_id: uuid.UUID | None = None
    due_on: datetime.date | None = None
    progress: Progress | None = None
    resolved: bool | None = None


class ItemResponse(ApiModel):
    item: Item


def participant_meeting_id(
    meeting_id: MeetingId,
    user: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> Meeting:
    return meetings_service.meeting_for_participant(session, meeting_id, user)


def participant_item(
    item_id: ItemId,
    user: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> ItemRow:
    """05 §0.3 参加者の判定 through the item's meeting, before the body is looked at."""
    return service.item_for_participant(session, item_id, user)


@router.get("/meetings/{meetingId}/items", operation_id="listMeetingItems", responses=FORBIDDEN)
def get_meeting_items(
    meeting: Annotated[Meeting, Depends(participant_meeting_id)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> MeetingItemsResponse:
    now = clock()
    found = service.meeting_items(session, meeting.id)
    latest = found.latest_confirmed
    return MeetingItemsResponse(
        todos=items_out(session, found.todos, now),
        opens=items_out(session, found.opens, now),
        latest_confirmed_session=SessionRef(id=latest.id, held_on=latest.held_on)
        if latest
        else None,
        today=today_in_tokyo(now),
    )


@router.get("/me/todos", operation_id="listMyTodos")
def get_my_todos(
    user: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> MyTodosResponse:
    now = clock()
    rows = service.my_todos(session, user)
    out = items_out(session, [item for item, _ in rows], now)
    return MyTodosResponse(
        todos=[
            MyTodo(**i.model_dump(), meeting_name=name)
            for i, (_, name) in zip(out, rows, strict=True)
        ],
        today=today_in_tokyo(now),
    )


@router.patch(
    "/items/{itemId}",
    operation_id="updateItem",
    dependencies=[Depends(require_csrf_header)],
    responses=FORBIDDEN,
)
def patch_item(
    body: ItemUpdate,
    item: Annotated[ItemRow, Depends(participant_item)],
    user: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> ItemResponse:
    now = clock()
    # model_fields_set also holds the extra keys; only the declared fields are changes.
    sent = body.model_fields_set & ItemUpdate.model_fields.keys()
    changes: dict[str, Any] = {name: getattr(body, name) for name in sent}
    scope_2 = {key for key in (body.model_extra or {}) if key == "content"}
    updated = service.update_item(session, user, item, changes, scope_2, now)
    return ItemResponse(item=items_out(session, [updated], now)[0])
