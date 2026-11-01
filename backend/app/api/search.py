"""API-26 検索 (docs/design/05-api-ipo.md, Scope 2: F-21, F-25)."""

import datetime
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy.orm import Session

from app.api.deps import current_user
from app.api.errors import ApiError
from app.db import get_session
from app.models import User
from app.schemas.base import ApiModel, StrippedStr
from app.schemas.sessions import Kind
from app.services import search as service

router = APIRouter(prefix="/api/v1")


class SearchQuery(ApiModel):
    """05 API-26 Input. An empty or missing keyword does not narrow the results (S-10 初期)."""

    q: Annotated[StrippedStr, Field(max_length=100)] = ""
    meeting_id: uuid.UUID | None = None
    held_from: datetime.date | None = None
    held_to: datetime.date | None = None


class MeetingName(ApiModel):
    id: uuid.UUID
    name: str


class SessionDate(ApiModel):
    id: uuid.UUID
    held_on: datetime.date


class SearchResult(ApiModel):
    item_id: uuid.UUID
    kind: Kind
    content: str
    meeting: MeetingName
    session: SessionDate


class SearchResponse(ApiModel):
    results: list[SearchResult]
    truncated: bool


@router.get("/search", operation_id="search")
def get_search(
    params: Annotated[SearchQuery, Query()],
    user: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> SearchResponse:
    """API-26 (Scope 2). A meeting the user is not in gives no results rather than 403."""
    if params.held_from and params.held_to and params.held_to < params.held_from:
        details = [{"field": "heldTo", "rule": "range"}]
        raise ApiError(400, "E-VALIDATION", "request validation failed", details)
    found, truncated = service.search(
        session, user, params.q, params.meeting_id, params.held_from, params.held_to
    )
    return SearchResponse(
        results=[
            SearchResult(
                item_id=f.item.id,
                kind=f.item.kind,
                content=f.item.content,
                meeting=MeetingName(id=f.item.meeting_id, name=f.meeting_name),
                session=SessionDate(id=f.item.session_id, held_on=f.held_on),
            )
            for f in found
        ],
        truncated=truncated,
    )
