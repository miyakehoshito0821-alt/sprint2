"""API-05 利用者の一覧, API-06〜09 会議体, API-10 会議体の終了, API-11 管理用の会議体一覧
(docs/design/05-api-ipo.md)."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Path
from pydantic import AfterValidator, Field
from pydantic_core import PydanticCustomError
from sqlalchemy.orm import Session

from app.api.deps import admin, current_user, pm_or_admin, require_csrf_header
from app.clock import Clock, get_clock
from app.db import get_session
from app.models import Meeting as MeetingRow
from app.models import User
from app.schemas.base import ApiModel, TrimmedStr, UtcDatetime
from app.services import meetings as service

router = APIRouter(prefix="/api/v1")

FORBIDDEN: dict[int | str, dict[str, Any]] = {403: {"description": "E-FORBIDDEN"}}
# Kept as text: a malformed ID is E-FORBIDDEN like any meeting the user may not see (05 API-07).
MeetingId = Annotated[str, Path(alias="meetingId")]


class UserRef(ApiModel):
    id: uuid.UUID
    name: str
    is_active: bool

    @classmethod
    def of(cls, user: User) -> UserRef:
        return cls(id=user.id, name=user.name, is_active=user.is_active)


class UsersResponse(ApiModel):
    users: list[UserRef]


class Meeting(ApiModel):
    id: uuid.UUID
    name: str
    ended_at: UtcDatetime | None
    participants: list[UserRef]

    @classmethod
    def of(cls, session: Session, meeting: MeetingRow) -> Meeting:
        people = service.participants(session, meeting.id)
        return cls(
            id=meeting.id,
            name=meeting.name,
            ended_at=meeting.ended_at,
            participants=[UserRef.of(u) for u in people],
        )


class MeetingResponse(ApiModel):
    meeting: Meeting


class MeetingSummary(ApiModel):
    id: uuid.UUID
    name: str
    ended_at: UtcDatetime | None
    participant_count: int
    open_todo_count: int
    overdue_todo_count: int
    unresolved_open_count: int


class MeetingsResponse(ApiModel):
    meetings: list[MeetingSummary]


class AdminMeeting(ApiModel):
    id: uuid.UUID
    name: str
    ended_at: UtcDatetime | None
    participants: list[UserRef]
    is_participant: bool


class AdminMeetingsResponse(ApiModel):
    meetings: list[AdminMeeting]


def _unique(ids: list[uuid.UUID]) -> list[uuid.UUID]:
    if len(set(ids)) != len(ids):
        raise PydanticCustomError("duplicate", "participants repeat")
    return ids


# R-05-3: one to fifty users, no repeats; existence and activity are checked against T-01.
ParticipantIds = Annotated[
    list[uuid.UUID], Field(min_length=1, max_length=50), AfterValidator(_unique)
]


class MeetingCreate(ApiModel):
    name: Annotated[TrimmedStr, Field(max_length=100)]
    participant_ids: ParticipantIds


class ParticipantsUpdate(ApiModel):
    participant_ids: ParticipantIds


@router.get("/users", operation_id="listUsers")
def get_users(
    _: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> UsersResponse:
    return UsersResponse(users=[UserRef.of(u) for u in service.list_users(session)])


@router.get("/meetings", operation_id="listMyMeetings")
def get_meetings(
    user: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> MeetingsResponse:
    return MeetingsResponse(
        meetings=[
            MeetingSummary(
                id=c.meeting.id,
                name=c.meeting.name,
                ended_at=c.meeting.ended_at,
                participant_count=c.participants,
                open_todo_count=c.open_todos,
                overdue_todo_count=c.overdue_todos,
                unresolved_open_count=c.unresolved_open_items,
            )
            for c in service.my_meetings(session, user, clock())
        ]
    )


@router.get("/meetings/{meetingId}", operation_id="getMeeting", responses=FORBIDDEN)
def get_meeting(
    meeting_id: MeetingId,
    user: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> MeetingResponse:
    meeting = service.meeting_for_participant(session, meeting_id, user)
    return MeetingResponse(meeting=Meeting.of(session, meeting))


@router.post(
    "/meetings",
    operation_id="createMeeting",
    status_code=201,
    dependencies=[Depends(require_csrf_header)],
    responses=FORBIDDEN,
)
def post_meeting(
    body: MeetingCreate,
    _: Annotated[User, Depends(pm_or_admin)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> MeetingResponse:
    meeting = service.create_meeting(session, body.name, body.participant_ids, clock())
    return MeetingResponse(meeting=Meeting.of(session, meeting))


@router.put(
    "/meetings/{meetingId}/participants",
    operation_id="updateParticipants",
    dependencies=[Depends(require_csrf_header)],
    responses={**FORBIDDEN, 409: {"description": "E-PARTICIPANT-HAS-OPEN-TODOS"}},
)
def put_participants(
    meeting_id: MeetingId,
    body: ParticipantsUpdate,
    user: Annotated[User, Depends(pm_or_admin)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> MeetingResponse:
    meeting = service.replace_participants(session, user, meeting_id, body.participant_ids, clock())
    return MeetingResponse(meeting=Meeting.of(session, meeting))


@router.post(
    "/meetings/{meetingId}/end",
    operation_id="endMeeting",
    dependencies=[Depends(require_csrf_header)],
    responses=FORBIDDEN,
)
def post_end(
    meeting_id: MeetingId,
    user: Annotated[User, Depends(pm_or_admin)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> MeetingResponse:
    """API-10 (Scope 2): cannot be undone; an ended meeting answers 200 unchanged (Q27)."""
    meeting = service.end_meeting(session, user, meeting_id, clock())
    return MeetingResponse(meeting=Meeting.of(session, meeting))


@router.get("/admin/meetings", operation_id="adminListMeetings", responses=FORBIDDEN)
def get_admin_meetings(
    user: Annotated[User, Depends(admin)],
    session: Annotated[Session, Depends(get_session)],
) -> AdminMeetingsResponse:
    result = []
    for meeting in service.all_meetings(session):
        people = service.participants(session, meeting.id)
        result.append(
            AdminMeeting(
                id=meeting.id,
                name=meeting.name,
                ended_at=meeting.ended_at,
                participants=[UserRef.of(u) for u in people],
                is_participant=any(u.id == user.id for u in people),
            )
        )
    return AdminMeetingsResponse(meetings=result)
