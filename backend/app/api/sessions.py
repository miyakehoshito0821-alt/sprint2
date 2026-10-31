"""API-12 開催回の一覧, API-13 開催回の取得, API-20 開催回を作って確定, API-21 外した候補の一覧,
API-23 開催回の項目の一覧 (docs/design/05-api-ipo.md)."""

import datetime
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path
from sqlalchemy.orm import Session

from app.api.deps import current_user, require_csrf_header
from app.api.items import Item, items_out
from app.api.meetings import FORBIDDEN, MeetingId, UserRef
from app.clock import Clock, get_clock
from app.db import get_session
from app.models import Meeting, MeetingSession, User
from app.schemas.base import ApiModel, UtcDatetime
from app.schemas.sessions import ConfirmSession, Kind
from app.services import confirm
from app.services import meetings as meetings_service
from app.services import sessions as service

router = APIRouter(prefix="/api/v1")

# Kept as text: a malformed ID is E-FORBIDDEN like any session the user may not see (05 §0.3).
SessionId = Annotated[str, Path(alias="sessionId")]


def participant_meeting(
    meeting_id: MeetingId,
    user: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> Meeting:
    """05 §0.3 参加者の判定 as a dependency, so a user outside the meeting gets 403 before the
    body is looked at (05 API-20 step 1)."""
    return meetings_service.meeting_for_participant(session, meeting_id, user)


def participant_session(
    session_id: SessionId,
    user: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> MeetingSession:
    """05 §0.3 参加者の判定 through the session's meeting (API-13 step 2, API-21, API-23)."""
    return service.session_for_participant(session, session_id, user)


Status = Literal["draft", "confirmed"]


def _user_ref(users: dict[uuid.UUID, User], user_id: uuid.UUID | None) -> UserRef | None:
    return UserRef.of(users[user_id]) if user_id else None


class SessionSummary(ApiModel):
    """API-12. createdBy is Scope 2 (05 §0.1)."""

    id: uuid.UUID
    held_on: datetime.date
    status: Status
    confirmed_by: UserRef | None
    confirmed_at: UtcDatetime | None


class SessionsResponse(ApiModel):
    sessions: list[SessionSummary]


class SessionDetail(ApiModel):
    """API-13. rawText and candidates are Scope 2 (05 §0.1, TC-SC-08)."""

    id: uuid.UUID
    meeting_id: uuid.UUID
    held_on: datetime.date
    status: Status
    participants: list[UserRef]
    confirmed_by: UserRef | None
    confirmed_at: UtcDatetime | None


class SessionResponse(ApiModel):
    session: SessionDetail


class Exclusion(ApiModel):
    id: uuid.UUID
    kind: Kind
    content: str
    excluded_by: UserRef
    excluded_at: UtcDatetime


class ExclusionsResponse(ApiModel):
    excluded: list[Exclusion]


class ItemsResponse(ApiModel):
    items: list[Item]


@router.get("/meetings/{meetingId}/sessions", operation_id="listSessions", responses=FORBIDDEN)
def get_sessions(
    meeting: Annotated[Meeting, Depends(participant_meeting)],
    session: Annotated[Session, Depends(get_session)],
) -> SessionsResponse:
    rows = service.list_sessions(session, meeting.id)
    users = service.users_by_id(session, {r.confirmed_by for r in rows})
    return SessionsResponse(
        sessions=[
            SessionSummary(
                id=r.id,
                held_on=r.held_on,
                status=r.status,
                confirmed_by=_user_ref(users, r.confirmed_by),
                confirmed_at=r.confirmed_at,
            )
            for r in rows
        ]
    )


@router.get("/sessions/{sessionId}", operation_id="getSession", responses=FORBIDDEN)
def get_session_detail(
    found: Annotated[MeetingSession, Depends(participant_session)],
    session: Annotated[Session, Depends(get_session)],
) -> SessionResponse:
    users = service.users_by_id(session, {found.confirmed_by})
    return SessionResponse(
        session=SessionDetail(
            id=found.id,
            meeting_id=found.meeting_id,
            held_on=found.held_on,
            status=found.status,
            participants=[UserRef.of(u) for u in service.attendees(session, found.id)],
            confirmed_by=_user_ref(users, found.confirmed_by),
            confirmed_at=found.confirmed_at,
        )
    )


@router.get(
    "/sessions/{sessionId}/excluded-candidates",
    operation_id="listExclusions",
    responses=FORBIDDEN,
)
def get_exclusions(
    found: Annotated[MeetingSession, Depends(participant_session)],
    session: Annotated[Session, Depends(get_session)],
) -> ExclusionsResponse:
    rows = service.excluded_candidates(session, found.id)
    users = service.users_by_id(session, {r.excluded_by for r in rows})
    return ExclusionsResponse(
        excluded=[
            Exclusion(
                id=r.id,
                kind=r.kind,
                content=r.content,
                excluded_by=UserRef.of(users[r.excluded_by]),
                excluded_at=r.excluded_at,
            )
            for r in rows
        ]
    )


@router.get("/sessions/{sessionId}/items", operation_id="listSessionItems", responses=FORBIDDEN)
def get_session_items(
    found: Annotated[MeetingSession, Depends(participant_session)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> ItemsResponse:
    return ItemsResponse(
        items=items_out(session, service.session_items(session, found.id), clock())
    )


class SessionCreated(ApiModel):
    session_id: uuid.UUID


@router.post(
    "/meetings/{meetingId}/sessions/confirmed",
    operation_id="confirmSession",
    status_code=201,
    dependencies=[Depends(require_csrf_header)],
    responses={
        **FORBIDDEN,
        409: {"description": "E-MEETING-ENDED, E-ALREADY-CREATED"},
    },
)
def post_confirmed_session(
    body: ConfirmSession,
    meeting: Annotated[Meeting, Depends(participant_meeting)],
    user: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> SessionCreated:
    session_id = confirm.confirm_session(session, user, meeting.id, body, clock())
    return SessionCreated(session_id=session_id)
