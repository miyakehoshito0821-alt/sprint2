"""F-03 パスワード変更と初回の強制 against the database (07 §2.3 TC-03-*, TC-N-06).
The passwords are fictional test values kept only in this file (N-08).
"""

import uuid
from collections.abc import Iterator
from typing import Annotated, Any

import httpx2
import pytest
from fastapi import APIRouter, Depends
from fastapi.testclient import TestClient
from sqlalchemy import Connection, text

from app.api.deps import current_user
from app.main import app
from app.models import User
from tests.api_client import FETCH, set_password
from tests.api_client import login as login_as
from tests.seed import SeedBase

PASSWORD = "test-only-password-U2"
NEW_PASSWORD = "test-only-new-password"
EMAIL = "sato.kenta@example.com"


@pytest.fixture
def u2(db: Connection, seed: SeedBase) -> uuid.UUID:
    set_password(db, seed.users["U2"], PASSWORD)
    return seed.users["U2"]


@pytest.fixture
def first_login(db: Connection, u2: uuid.UUID) -> uuid.UUID:
    """U2 still on the temporary password PASSWORD."""
    db.execute(text("UPDATE users SET must_change_password = true WHERE id = :id"), {"id": u2})
    return u2


@pytest.fixture
def protected() -> Iterator[None]:
    """Stands in for API-24 / API-06 / API-07 until they exist: an operation guarded the way
    every protected operation except API-02/03/04 is."""
    router = APIRouter()

    @router.get("/api/v1/test-protected", operation_id="testProtected")
    def guarded(user: Annotated[User, Depends(current_user)]) -> dict[str, str]:
        return {"id": str(user.id)}

    app.include_router(router)
    yield
    app.router.routes = [
        r for r in app.router.routes if getattr(r, "path", None) != "/api/v1/test-protected"
    ]
    app.openapi_schema = None


def change(client: TestClient, current: str, new: str) -> httpx2.Response:
    body = {"currentPassword": current, "newPassword": new}
    return client.put("/api/v1/me/password", json=body, headers=FETCH)


def validation(field: str, rule: str) -> dict[str, Any]:
    return {
        "error": {
            "code": "E-VALIDATION",
            "message": "request validation failed",
            "details": [{"field": field, "rule": rule}],
        }
    }


def password_hash(db: Connection, user_id: uuid.UUID) -> str:
    return str(
        db.execute(text("SELECT password_hash FROM users WHERE id = :id"), {"id": user_id}).scalar()
    )


def test_change_password(client: TestClient, db: Connection, u2: uuid.UUID) -> None:
    # TC-03-01, TC-N-06
    assert login_as(client, EMAIL, PASSWORD).status_code == 200

    response = change(client, PASSWORD, NEW_PASSWORD)

    assert response.status_code == 200
    assert response.json()["user"]["mustChangePassword"] is False
    stored = password_hash(db, u2)
    assert stored.startswith("$argon2") and NEW_PASSWORD not in stored
    assert client.post("/api/v1/auth/logout", headers=FETCH).status_code == 204
    assert login_as(client, EMAIL, NEW_PASSWORD).status_code == 200
    assert login_as(client, EMAIL, PASSWORD).status_code == 401


def test_new_password_shorter_than_12_is_refused(
    client: TestClient, db: Connection, u2: uuid.UUID
) -> None:
    # TC-03-02
    assert login_as(client, EMAIL, PASSWORD).status_code == 200
    before = password_hash(db, u2)

    response = change(client, PASSWORD, "elevenchars")

    assert response.status_code == 400
    assert response.json() == validation("newPassword", "min_length")
    assert password_hash(db, u2) == before


def test_wrong_current_password_is_refused(
    client: TestClient, db: Connection, u2: uuid.UUID
) -> None:
    # TC-03-05
    assert login_as(client, EMAIL, PASSWORD).status_code == 200
    before = password_hash(db, u2)

    response = change(client, "test-only-wrong-password", NEW_PASSWORD)

    assert response.status_code == 400
    assert response.json() == validation("currentPassword", "mismatch")
    assert password_hash(db, u2) == before


def test_temporary_password_cannot_be_kept(
    client: TestClient, db: Connection, first_login: uuid.UUID
) -> None:
    # TC-03-06
    assert login_as(client, EMAIL, PASSWORD).status_code == 200

    response = change(client, PASSWORD, PASSWORD)

    assert response.status_code == 400
    assert response.json() == validation("newPassword", "same_as_temporary")


def test_same_password_is_allowed_after_the_first_change(client: TestClient, u2: uuid.UUID) -> None:
    # R-03-4 applies only to the temporary password
    assert login_as(client, EMAIL, PASSWORD).status_code == 200
    assert change(client, PASSWORD, PASSWORD).status_code == 200


def test_first_login_may_use_only_api_02_03_04(
    client: TestClient, first_login: uuid.UUID, protected: None
) -> None:
    # TC-03-03
    assert login_as(client, EMAIL, PASSWORD).status_code == 200

    refused = client.get("/api/v1/test-protected")
    assert refused.status_code == 403
    assert refused.json()["error"]["code"] == "E-PASSWORD-CHANGE-REQUIRED"
    assert client.get("/api/v1/me").json()["user"]["mustChangePassword"] is True

    assert change(client, PASSWORD, NEW_PASSWORD).status_code == 200
    assert client.get("/api/v1/test-protected").json() == {"id": str(first_login)}
    assert client.post("/api/v1/auth/logout", headers=FETCH).status_code == 204


def test_other_logins_end_and_this_one_stays(
    client: TestClient, u2: uuid.UUID, protected: None
) -> None:
    # TC-03-07: two devices, cookie A changes the password
    assert login_as(client, EMAIL, PASSWORD).status_code == 200
    cookie_b = client.cookies["session"]
    client.cookies.clear()
    assert login_as(client, EMAIL, PASSWORD).status_code == 200
    cookie_a = client.cookies["session"]

    assert change(client, PASSWORD, NEW_PASSWORD).status_code == 200

    client.cookies.clear()
    client.cookies.set("session", cookie_a, path="/api")
    assert client.get("/api/v1/me").status_code == 200
    client.cookies.clear()
    client.cookies.set("session", cookie_b, path="/api")
    assert client.get("/api/v1/me").status_code == 401


def test_change_password_needs_a_login_and_the_header(client: TestClient, u2: uuid.UUID) -> None:
    assert change(client, PASSWORD, NEW_PASSWORD).status_code == 401
    assert login_as(client, EMAIL, PASSWORD).status_code == 200
    body = {"currentPassword": PASSWORD, "newPassword": NEW_PASSWORD}
    no_header = client.put("/api/v1/me/password", json=body)
    assert no_header.status_code == 403
    assert no_header.json()["error"]["code"] == "E-CSRF"
