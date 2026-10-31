"""Common error shape and codes (05 §0.5–§0.7).

Every error is `{"error": {"code", "message", "details"}}`. The message is English, for developers
and logs; the screen picks its Japanese text from the code and details (03).
"""

import logging
from collections.abc import Sequence
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.security.cookies import clear_session_cookie

logger = logging.getLogger(__name__)

# Pydantic error types → the E-VALIDATION rule names of 05 §0.7. Custom errors raised with
# PydanticCustomError use the rule name itself as their type.
_RULES_BY_TYPE = {
    "missing": "required",
    "string_too_long": "max_length",
    "string_too_short": "min_length",
}
# Pydantic reports "too_long"/"too_short" for both strings (when a validator wraps the str type)
# and lists, so the input decides between the string rule and the list rule.
_LENGTH_RULES = {"too_long": ("max_length", "max_items"), "too_short": ("min_length", "min_items")}
_RULE_NAMES = {
    "required",
    "max_length",
    "min_length",
    "format",
    "max_items",
    "min_items",
    "duplicate",
    "not_participant",
    "inactive_user",
    "unknown_user",
    "not_applicable",
    "not_editable",
    "ai_estimate_unconfirmed",
    "mismatch",
    "same_as_temporary",
    "range",
    "empty_update",
}


class ApiError(Exception):
    """Raised by services and dependencies; turned into the common error shape."""

    def __init__(
        self, status: int, code: str, message: str, details: Sequence[dict[str, Any]] = ()
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.details = list(details)


def error_body(code: str, message: str, details: Sequence[dict[str, Any]] = ()) -> dict[str, Any]:
    return {"error": {"code": code, "message": message, "details": list(details)}}


def operation_id(request: Request) -> str | None:
    route = request.scope.get("route")
    return getattr(route, "operation_id", None)


def _field_path(loc: Sequence[str | int]) -> str:
    path = ""
    for part in loc:
        if isinstance(part, int):
            path += f"[{part}]"
        else:
            path += f".{part}" if path else part
    return path


def _validation_detail(error: dict[str, Any]) -> dict[str, Any]:
    loc: list[str | int] = list(error["loc"])
    if loc and loc[0] in ("body", "query", "path"):
        loc = loc[1:]
    error_type = error["type"]
    if error_type in _RULE_NAMES:
        rule = error_type
    elif error_type in _LENGTH_RULES:
        string_rule, list_rule = _LENGTH_RULES[error_type]
        rule = string_rule if isinstance(error.get("input"), str) else list_rule
    else:
        rule = _RULES_BY_TYPE.get(error_type, "format")
    detail: dict[str, Any] = {"field": _field_path(loc), "rule": rule}
    if len(loc) >= 2 and loc[0] == "candidates" and isinstance(loc[1], int):
        detail["index"] = loc[1]
    return detail


async def _api_error(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, ApiError)
    response = JSONResponse(error_body(exc.code, exc.message, exc.details), status_code=exc.status)
    if exc.code == "E-UNAUTHORIZED":
        clear_session_cookie(response)  # 05 §0.2
    return response


async def _validation_error(request: Request, exc: Exception) -> JSONResponse:
    # FastAPI's default is 422; 05 §0.6 uses 400 E-VALIDATION.
    assert isinstance(exc, RequestValidationError)
    details = [_validation_detail(error) for error in exc.errors()]
    return JSONResponse(
        error_body("E-VALIDATION", "request validation failed", details), status_code=400
    )


async def _unexpected_error(request: Request, exc: Exception) -> JSONResponse:
    logger.error(
        "server error",
        extra={
            "operation": operation_id(request),
            "code": "E-INTERNAL",
            "user": getattr(request.state, "user_id", None),
        },
        exc_info=exc,
    )
    return JSONResponse(error_body("E-INTERNAL", "internal error"), status_code=500)


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(ApiError, _api_error)
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_exception_handler(Exception, _unexpected_error)


def document_validation_errors(schema: dict[str, Any]) -> dict[str, Any]:
    """Document 400 E-VALIDATION instead of FastAPI's default 422, which is never returned.
    Idempotent, so it can run on the cached schema."""
    for path in schema.get("paths", {}).values():
        for operation in path.values():
            responses = operation.get("responses", {})
            if responses.pop("422", None) is not None:
                responses["400"] = {"description": "E-VALIDATION"}
    schemas = schema.get("components", {}).get("schemas", {})
    for name in ("HTTPValidationError", "ValidationError", "ValidationErrorCtx"):
        schemas.pop(name, None)
    return schema
