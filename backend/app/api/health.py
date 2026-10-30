"""API-34 死活確認 (docs/design/05-api-ipo.md)."""

import logging
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import Engine, text
from sqlalchemy.exc import SQLAlchemyError

from app.db import get_engine

logger = logging.getLogger(__name__)

router = APIRouter()


class Health(BaseModel):
    status: Literal["ok"]


@router.get(
    "/api/health",
    operation_id="getHealth",
    response_model=Health,
    responses={503: {"description": "E-UNAVAILABLE"}},
)
def get_health(engine: Annotated[Engine, Depends(get_engine)]) -> Health | JSONResponse:
    try:
        with engine.connect() as connection:
            connection.execute(text("SET statement_timeout = 5000"))
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        # Logged as a server error (05 §0.9); success is not logged.
        logger.error(
            "server error", extra={"operation": "getHealth", "code": "E-UNAVAILABLE"}, exc_info=exc
        )
        return JSONResponse(
            status_code=503,
            content={
                "error": {
                    "code": "E-UNAVAILABLE",
                    "message": "database is unreachable",
                    "details": [],
                }
            },
        )
    return Health(status="ok")
