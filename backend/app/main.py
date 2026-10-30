"""FastAPI application. nginx forwards /api/ here (06 §1)."""

from fastapi import FastAPI

from app.api import health
from app.api.errors import install_error_handlers
from app.config import get_settings
from app.log import configure_logging

configure_logging(get_settings().log_level)

app = FastAPI(title="議事録タスク抽出アシスタント API", version="1")
install_error_handlers(app)
app.include_router(health.router)
