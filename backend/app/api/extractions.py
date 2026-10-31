"""API-17 AI 抽出の実行 (docs/design/05-api-ipo.md)."""

import datetime
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.ai.client import Extractor, get_extractor
from app.api.deps import current_user, require_csrf_header
from app.api.meetings import FORBIDDEN
from app.api.sessions import participant_meeting
from app.db import get_session
from app.models import Meeting, User
from app.schemas.base import ApiModel
from app.schemas.sessions import ExtractRequest, Kind
from app.services import extraction

router = APIRouter(prefix="/api/v1")


class ExtractedCandidate(ApiModel):
    kind: Kind
    content: str
    assignee_id: uuid.UUID | None
    due_on: datetime.date | None
    ai_assignee_unconfirmed: bool
    ai_due_unconfirmed: bool
    source: Literal["ai"]


class ExtractionResponse(ApiModel):
    candidates: list[ExtractedCandidate]


@router.post(
    "/meetings/{meetingId}/extractions",
    operation_id="extract",
    dependencies=[Depends(require_csrf_header)],
    responses={
        **FORBIDDEN,
        409: {"description": "E-MEETING-ENDED, E-AI-DISABLED"},
        502: {"description": "E-AI-FAILED"},
        504: {"description": "E-AI-TIMEOUT"},
    },
)
def post_extraction(
    body: ExtractRequest,
    meeting: Annotated[Meeting, Depends(participant_meeting)],
    user: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
    extractor: Annotated[Extractor | None, Depends(get_extractor)],
) -> ExtractionResponse:
    candidates = extraction.extract(
        session, user, meeting.id, body.held_on, body.raw_text, extractor
    )
    return ExtractionResponse(
        candidates=[
            ExtractedCandidate(
                kind=c.kind,
                content=c.content,
                assignee_id=c.assignee_id,
                due_on=c.due_on,
                ai_assignee_unconfirmed=c.ai_assignee_unconfirmed,
                ai_due_unconfirmed=c.ai_due_unconfirmed,
                source="ai",
            )
            for c in candidates
        ]
    )
