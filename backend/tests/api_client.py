"""The real app against the test's transaction, with a clock the test moves (07 §0.3).
Fixtures `clock`, `client` and `as_` are in tests/integration/conftest.py.
"""

import datetime
import uuid
from typing import Any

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


def candidate(kind: str = "decision", content: str = "内容", **values: Any) -> dict[str, Any]:
    """A CandidateIn (05 §3) that API-20 accepts as it is, with `values` in camelCase."""
    body = {
        "id": str(uuid.uuid4()),
        "kind": kind,
        "content": content,
        "assigneeId": None,
        "dueOn": None,
        "aiAssigneeUnconfirmed": False,
        "aiDueUnconfirmed": False,
        "source": "manual",
        "excludedAt": None,
    }
    return body | {k: str(v) if isinstance(v, uuid.UUID) else v for k, v in values.items()}


def todo(assignee: uuid.UUID, content: str = "ToDo", **values: Any) -> dict[str, Any]:
    return candidate("todo", content, assigneeId=assignee, **values)


def confirm(
    client: TestClient,
    meeting_id: Any,
    candidates: list[dict[str, Any]] | None = None,
    held_on: str = "2026-10-20",
    **values: Any,
) -> httpx2.Response:
    """API-20 with a valid body; `values` (camelCase) replace or remove (None) its fields."""
    body: dict[str, Any] = {
        "sessionId": str(uuid.uuid4()),
        "heldOn": held_on,
        "participantIds": [],
        "rawText": "田中: 今日の議題は…",
        "candidates": candidates or [],
    }
    for key, value in values.items():
        if value is None:
            body.pop(key)
        else:
            body[key] = value
    url = f"/api/v1/meetings/{meeting_id}/sessions/confirmed"
    return client.post(url, json=body, headers=FETCH)


def create_draft(
    client: TestClient, meeting_id: Any, held_on: str = "2026-10-20", **values: Any
) -> httpx2.Response:
    """API-14 with a valid body; `values` (camelCase) replace or remove (None) its fields."""
    body: dict[str, Any] = {
        "sessionId": str(uuid.uuid4()),
        "heldOn": held_on,
        "participantIds": [],
        "rawText": "田中: 今日の議題は…",
    }
    for key, value in values.items():
        if value is None:
            body.pop(key)
        else:
            body[key] = value
    return client.post(f"/api/v1/meetings/{meeting_id}/sessions", json=body, headers=FETCH)


def save_candidates(
    client: TestClient, session_id: Any, candidates: list[dict[str, Any]]
) -> httpx2.Response:
    """API-18"""
    url = f"/api/v1/sessions/{session_id}/candidates"
    return client.put(url, json={"candidates": candidates}, headers=FETCH)


def confirm_draft(
    client: TestClient, session_id: Any, candidates: list[dict[str, Any]]
) -> httpx2.Response:
    """API-33"""
    url = f"/api/v1/sessions/{session_id}/confirm"
    return client.post(url, json={"candidates": candidates}, headers=FETCH)
