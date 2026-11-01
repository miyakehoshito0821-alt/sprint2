"""Integration tests run against a real PostgreSQL 18 (Docker Compose locally, the service container
in CI). The test database is recreated and migrated to head once per session; each test's work is
rolled back.
"""

import os
from collections.abc import Iterator

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import Connection, create_engine, text
from sqlalchemy.orm import Session

from app.clock import get_clock
from app.config import get_settings
from app.db import get_engine, get_session
from app.main import app
from tests.api_client import As, Clock
from tests.conftest import BASE_SETTINGS
from tests.secrets_record import recording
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


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def client(db: Connection, clock: Clock) -> Iterator[TestClient]:
    """The app on the test's connection: commits in the services become savepoints. The
    credentials it generates are written down for CI's TC-N-08 check (tests/secrets_record.py)."""

    def session() -> Iterator[Session]:
        with Session(bind=db, join_transaction_mode="create_savepoint") as s:
            yield s

    app.dependency_overrides[get_session] = session
    app.dependency_overrides[get_clock] = lambda: clock
    with TestClient(recording(app)) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def as_(client: TestClient, db: Connection, seed: SeedBase) -> As:
    return As(client, db, seed)
