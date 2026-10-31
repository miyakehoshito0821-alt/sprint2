"""API-20 開催回を作って確定 (docs/design/05-api-ipo.md)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import current_user, require_csrf_header
from app.api.meetings import FORBIDDEN, MeetingId
from app.clock import Clock, get_clock
from app.db import get_session
from app.models import Meeting, User
from app.schemas.base import ApiModel
from app.schemas.sessions import ConfirmSession
from app.services import confirm
from app.services import meetings as meetings_service

router = APIRouter(prefix="/api/v1")


def participant_meeting(
    meeting_id: MeetingId,
    user: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> Meeting:
    """05 §0.3 参加者の判定 as a dependency, so a user outside the meeting gets 403 before the
    body is looked at (05 API-20 step 1)."""
    return meetings_service.meeting_for_participant(session, meeting_id, user)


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
