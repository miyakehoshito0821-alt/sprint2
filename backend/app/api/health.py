"""API-34 死活確認 (docs/design/05-api-ipo.md)."""

import logging
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from sqlalchemy import Engine, text
from sqlalchemy.exc import SQLAlchemyError

from app.api.errors import ApiError
from app.db import get_engine
from app.schemas.base import ApiModel

logger = logging.getLogger(__name__)

router = APIRouter()


class Health(ApiModel):
    status: Literal["ok"]


@router.get(
    "/api/health",
    operation_id="getHealth",
    responses={503: {"description": "E-UNAVAILABLE"}},
)
def get_health(engine: Annotated[Engine, Depends(get_engine)]) -> Health:
    try:
        with engine.connect() as connection:
            connection.execute(text("SET statement_timeout = 5000"))
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        # Logged as a server error (05 §0.9); success is not logged.
        logger.error(
            "server error", extra={"operation": "getHealth", "code": "E-UNAVAILABLE"}, exc_info=exc
        )
        raise ApiError(503, "E-UNAVAILABLE", "database is unreachable") from exc
    return Health(status="ok")
