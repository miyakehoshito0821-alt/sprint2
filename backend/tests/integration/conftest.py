"""Integration tests run against a real PostgreSQL 18 (Docker Compose locally, the service container
in CI). The test database is recreated and migrated to head once per session; each test's work is
rolled back.
"""

import os
from collections.abc import Iterator

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Connection, create_engine, text

from app.config import get_settings
from app.db import get_engine
from tests.conftest import BASE_SETTINGS
from tests.seed import SeedBase, insert_seed_base

ALEMBIC_INI = os.path.join(os.path.dirname(__file__), "..", "..", "alembic.ini")


def _recreate_test_database() -> None:
    admin = create_engine(
        BASE_SETTINGS.model_copy(update={"database_name": "postgres"}).database_url,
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


@pytest.fixture
def seed(db: Connection) -> SeedBase:
    """SEED-BASE (07 §0.4) inside the test's transaction."""
    return insert_seed_base(db)
