"""FastAPI application. nginx forwards /api/ here (06 §1)."""

from typing import Any

from fastapi import FastAPI

from app.api import (
    admin_users,
    auth,
    extractions,
    health,
    items,
    meetings,
    search,
    sessions,
    settings,
)
from app.api.errors import document_validation_errors, install_error_handlers
from app.config import get_settings
from app.log import configure_logging

configure_logging(get_settings().log_level)


class App(FastAPI):
    def openapi(self) -> dict[str, Any]:
        # https://fastapi.tiangolo.com/how-to/extending-openapi/ (FastAPI caches the schema)
        return document_validation_errors(super().openapi())


app = App(title="議事録タスク抽出アシスタント API", version="1")
install_error_handlers(app)
app.include_router(health.router)
app.include_router(auth.router)
app.include_router(meetings.router)
app.include_router(sessions.router)
app.include_router(extractions.router)
app.include_router(items.router)
app.include_router(search.router)
app.include_router(admin_users.router)
app.include_router(settings.router)
