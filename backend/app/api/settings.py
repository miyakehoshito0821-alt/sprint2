"""API-15 AI 抽出の設定の取得, API-16 AI 抽出の設定の変更 (docs/design/05-api-ipo.md)."""

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import admin, current_user, require_csrf_header
from app.clock import Clock, get_clock
from app.db import get_session
from app.models import SystemSettings, User
from app.schemas.base import ApiModel, UtcDatetime
from app.services import settings as service

router = APIRouter(prefix="/api/v1")


class AiExtractionSetting(ApiModel):
    enabled: bool
    updated_at: UtcDatetime

    @classmethod
    def of(cls, row: SystemSettings) -> AiExtractionSetting:
        return cls(enabled=row.ai_extraction_enabled, updated_at=row.updated_at)


class AiExtractionUpdate(ApiModel):
    enabled: bool


@router.get("/settings/ai-extraction", operation_id="getAiEnabled")
def get_ai_extraction(
    _: Annotated[User, Depends(current_user)],
    session: Annotated[Session, Depends(get_session)],
) -> AiExtractionSetting:
    return AiExtractionSetting.of(service.ai_extraction(session))


@router.put(
    "/settings/ai-extraction",
    operation_id="setAiEnabled",
    dependencies=[Depends(require_csrf_header)],
    responses={403: {"description": "E-FORBIDDEN"}},
)
def put_ai_extraction(
    body: AiExtractionUpdate,
    user: Annotated[User, Depends(admin)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> AiExtractionSetting:
    return AiExtractionSetting.of(service.set_ai_extraction(session, user, body.enabled, clock()))
