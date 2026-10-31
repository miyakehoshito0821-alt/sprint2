"""The real app against the test's transaction, with a clock the test moves (07 §0.3).
Fixtures `clock`, `client` and `as_` are in tests/integration/conftest.py.
"""

import datetime
import uuid

import httpx2
from fastapi.testclient import TestClient
from sqlalchemy import Connection, text

from app.security.passwords import hash_password
from tests.seed import USERS, SeedBase

NOW = datetime.datetime(2026, 10, 19, 1, 0, tzinfo=datetime.UTC)
FETCH = {"X-Requested-With": "fetch"}


class Clock:
    def __init__(self) -> None:
        self.now = NOW

    def __call__(self) -> datetime.datetime:
        return self.now

    def advance(self, **delta: float) -> None:
        self.now += datetime.timedelta(**delta)


def set_password(db: Connection, user_id: uuid.UUID, password: str) -> None:
    """Test passwords live only in the test code (N-08)."""
    db.execute(
        text("UPDATE users SET password_hash = :h WHERE id = :id"),
        {"h": hash_password(password), "id": user_id},
    )


def login(client: TestClient, email: str, password: str) -> httpx2.Response:
    body = {"email": email, "password": password}
    return client.post("/api/v1/auth/login", json=body, headers=FETCH)


EMAILS = {key: email for key, _, email, *_ in USERS}


class As:
    """Logs the client in as one of the SEED-BASE users (U1〜U8)."""

    def __init__(self, client: TestClient, db: Connection, seed: SeedBase) -> None:
        self.client, self.db, self.seed = client, db, seed

    def __call__(self, key: str) -> TestClient:
        password = f"test-only-password-{key}"
        set_password(self.db, self.seed.users[key], password)
        self.client.cookies.clear()
        assert login(self.client, EMAILS[key], password).status_code == 200
        return self.client
