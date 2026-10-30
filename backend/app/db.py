"""Database engine. One connection pool per process."""

from functools import lru_cache

from sqlalchemy import Engine, create_engine

from app.config import get_settings

# 05 API-34: wait at most 5 seconds for a connection.
CONNECT_TIMEOUT_SECONDS = 5


@lru_cache
def get_engine() -> Engine:
    return create_engine(
        get_settings().database_url,
        pool_pre_ping=True,
        pool_timeout=CONNECT_TIMEOUT_SECONDS,
        connect_args={"connect_timeout": CONNECT_TIMEOUT_SECONDS},
    )
