"""FastAPI application. nginx forwards /api/ here (06 §1)."""

import logging

from fastapi import FastAPI

from app.api import health
from app.config import get_settings

logging.basicConfig(level=get_settings().log_level)

app = FastAPI(title="議事録タスク抽出アシスタント API")
app.include_router(health.router)
