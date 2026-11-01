"""API-12 開催回の一覧, API-13 開催回の取得, API-14 開催回の作成（下書き）, API-18 候補の保存,
API-19 下書きの削除,
API-20 開催回を作って確定, API-21 外した候補の一覧, API-23 開催回の項目の一覧, API-33 下書きの確定
(docs/design/05-api-ipo.md)."""

import datetime
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path, Response
from sqlalchemy.orm import Session

from app.api.deps import current_user, require_csrf_header
from app.api.items import Item, items_out
from app.api.meetings import FORBIDDEN, MeetingId, UserRef
from app.clock import Clock, get_clock
from app.db import get_session
from app.models import Candidate, Meeting, MeetingSession, User
from app.schemas.base import ApiModel, UtcDatetime
from app.schemas.sessions import (
    ConfirmDraft,
    ConfirmSession,
    CreateSession,
    Kind,
    SaveCandidates,
)
from app.services import confirm, drafts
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
    """API-12"""

    id: uuid.UUID
    held_on: datetime.date
    status: Status
    confirmed_by: UserRef | None
    confirmed_at: UtcDatetime | None
    created_by: UserRef


class SessionsResponse(ApiModel):
    sessions: list[SessionSummary]


class CandidateOut(ApiModel):
    """05 §3: CandidateIn and who excluded it (04 T-09)."""

    id: uuid.UUID
    kind: Kind
    content: str
    assignee_id: uuid.UUID | None
    due_on: datetime.date | None
    ai_assignee_unconfirmed: bool
    ai_due_unconfirmed: bool
    source: Literal["ai", "manual"]
    excluded_at: UtcDatetime | None
    excluded_by: UserRef | None


def candidates_out(session: Session, rows: list[Candidate]) -> list[CandidateOut]:
    users = service.users_by_id(session, {r.excluded_by for r in rows})
    return [
        CandidateOut(
            id=r.id,
            kind=r.kind,
            content=r.content,
            assignee_id=r.assignee_id,
            due_on=r.due_on,
            ai_assignee_unconfirmed=r.ai_assignee_unconfirmed,
            ai_due_unconfirmed=r.ai_due_unconfirmed,
            source=r.source,
            excluded_at=r.excluded_at,
            excluded_by=_user_ref(users, r.excluded_by),
        )
        for r in rows
    ]


class SessionDetail(ApiModel):
    """API-13. candidates is empty once the session is confirmed."""

    id: uuid.UUID
    meeting_id: uuid.UUID
    held_on: datetime.date
    status: Status
    participants: list[UserRef]
    confirmed_by: UserRef | None
    confirmed_at: UtcDatetime | None
    raw_text: str
    candidates: list[CandidateOut]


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
    users = service.users_by_id(
        session, {r.confirmed_by for r in rows} | {r.created_by for r in rows}
    )
    return SessionsResponse(
        sessions=[
            SessionSummary(
                id=r.id,
                held_on=r.held_on,
                status=r.status,
                confirmed_by=_user_ref(users, r.confirmed_by),
                confirmed_at=r.confirmed_at,
                created_by=UserRef.of(users[r.created_by]),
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
            raw_text=found.raw_text,
            # API-13 step 3: a confirmed session's candidates are in T-10 and T-11 (04 T-09).
            candidates=candidates_out(session, list(service.candidates(session, found.id)))
            if found.status == "draft"
            else [],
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


@router.post(
    "/meetings/{meetingId}/sessions",
    operation_id="createSession",
    status_code=201,
    dependencies=[Depends(require_csrf_header)],
    responses={
        **FORBIDDEN,
        409: {"description": "E-MEETING-ENDED, E-ALREADY-CREATED"},
    },
)
def post_session(
    body: CreateSession,
    meeting: Annotated[Meeting, Depends(participant_meeting)],
    user: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> SessionCreated:
    """API-14 (Scope 2): the draft that S-08 then fills in (F-19)."""
    return SessionCreated(session_id=drafts.create_draft(session, user, meeting, body, clock()))


@router.delete(
    "/sessions/{sessionId}",
    operation_id="deleteDraft",
    status_code=204,
    dependencies=[Depends(require_csrf_header)],
    responses={**FORBIDDEN, 409: {"description": "E-SESSION-CONFIRMED"}},
)
def delete_session(
    found: Annotated[MeetingSession, Depends(participant_session)],
    session: Annotated[Session, Depends(get_session)],
) -> Response:
    """API-19 (Scope 2)"""
    drafts.delete_draft(session, found)
    return Response(status_code=204)


class CandidatesSaved(ApiModel):
    candidates: list[CandidateOut]
    saved_at: UtcDatetime


@router.put(
    "/sessions/{sessionId}/candidates",
    operation_id="saveCandidates",
    dependencies=[Depends(require_csrf_header)],
    responses={**FORBIDDEN, 409: {"description": "E-SESSION-CONFIRMED"}},
)
def put_candidates(
    body: SaveCandidates,
    found: Annotated[MeetingSession, Depends(participant_session)],
    user: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> CandidatesSaved:
    """API-18 (Scope 2): 下書き保存 (S-08.E-43)."""
    draft = drafts.save_candidates(session, user, found, body.candidates, clock())
    return CandidatesSaved(
        candidates=candidates_out(session, list(service.candidates(session, draft.id))),
        saved_at=draft.updated_at,
    )


@router.post(
    "/sessions/{sessionId}/confirm",
    operation_id="confirmDraft",
    dependencies=[Depends(require_csrf_header)],
    responses={
        **FORBIDDEN,
        409: {"description": "E-SESSION-CONFIRMED, E-MEETING-ENDED"},
    },
)
def post_draft_confirmation(
    body: ConfirmDraft,
    found: Annotated[MeetingSession, Depends(participant_session)],
    user: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> SessionCreated:
    """API-33 (Scope 2): 確定する on a draft (S-08.E-44). 200, as the session already exists."""
    session_id = drafts.confirm_draft(session, user, found, body.candidates, clock())
    return SessionCreated(session_id=session_id)
