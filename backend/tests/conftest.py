"""Test database setup.

The tests run against `<DATABASE_NAME>_test` on the same PostgreSQL server (Docker Compose locally,
the service container in CI). It is recreated and migrated to head once per test session.
"""

import os
from collections.abc import Iterator

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Connection, create_engine, text

from app.config import Settings, get_settings
from app.db import get_engine

# Settings and the engine are built lazily and cached, so switching the name here (and clearing
# the caches in migrated_database) is enough to point the whole app at the test database.
_base = Settings()
os.environ["DATABASE_NAME"] = f"{_base.database_name}_test"

ALEMBIC_INI = os.path.join(os.path.dirname(__file__), "..", "alembic.ini")


def _recreate_test_database() -> None:
    admin = create_engine(
        _base.model_copy(update={"database_name": "postgres"}).database_url,
        isolation_level="AUTOCOMMIT",
    )
    name = os.environ["DATABASE_NAME"]
    with admin.connect() as connection:
        connection.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
        connection.execute(text(f'CREATE DATABASE "{name}"'))
    admin.dispose()


@pytest.fixture(scope="session", autouse=True)
def migrated_database() -> None:
    get_settings.cache_clear()
    get_engine.cache_clear()
    _recreate_test_database()
    command.upgrade(Config(ALEMBIC_INI), "head")


@pytest.fixture
def db() -> Iterator[Connection]:
    """A connection whose work is rolled back after the test."""
    with get_engine().connect() as connection:
        transaction = connection.begin()
        yield connection
        transaction.rollback()
