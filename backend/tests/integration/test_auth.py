"""F-01 ログイン・ログアウト against the database (07 §2.1 TC-01-*, TC-02-01's API-01 part).
The passwords are fictional test values kept only in this file (N-08).
"""

import datetime
import logging
import uuid
from collections.abc import Iterator
from typing import Any

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, Row, text
from sqlalchemy.orm import Session

from app.config import get_settings
from app.oneoff.initial_users import register_initial_users
from app.oneoff.inputs import InitialUsersInput
from tests.api_client import FETCH, NOW, Clock, set_password
from tests.api_client import login as login_as
from tests.seed import SeedBase

PASSWORD = "test-only-password-U2"


@pytest.fixture
def u2(db: Connection, seed: SeedBase) -> uuid.UUID:
    set_password(db, seed.users["U2"], PASSWORD)
    return seed.users["U2"]


def login(
    client: TestClient, email: str = "Sato.Kenta@Example.com", password: str = PASSWORD
) -> httpx2.Response:
    return login_as(client, email, password)


def user_row(db: Connection, user_id: uuid.UUID) -> Row[Any]:
    return db.execute(
        text("SELECT failed_login_count, locked_until FROM users WHERE id = :id"), {"id": user_id}
    ).one()


def session_count(db: Connection, user_id: uuid.UUID) -> int:
    count = db.execute(
        text("SELECT count(*) FROM auth_sessions WHERE user_id = :id"), {"id": user_id}
    ).scalar_one()
    return int(count)


def login_failed_body() -> dict[str, Any]:
    return {
        "error": {
            "code": "E-LOGIN-FAILED",
            "message": "e-mail address or password is incorrect",
            "details": [],
        }
    }


def test_login_succeeds(client: TestClient, db: Connection, u2: uuid.UUID) -> None:
    # TC-01-01: the address may differ in case
    response = login(client)

    assert response.status_code == 200
    assert response.json() == {
        "user": {
            "id": str(u2),
            "name": "佐藤 健太",
            "email": "sato.kenta@example.com",
            "isPm": False,
            "isAdmin": False,
            "mustChangePassword": False,
        }
    }
    cookie = response.headers["set-cookie"]
    assert cookie.startswith("session=")
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie and "Path=/api" in cookie
    assert "Max-Age=604800" in cookie and "Secure" not in cookie
    assert session_count(db, u2) == 1


def test_wrong_password_and_unknown_address_look_the_same(
    client: TestClient, db: Connection, u2: uuid.UUID, caplog: pytest.LogCaptureFixture
) -> None:
    # TC-01-02, and the login-failure log of 05 §0.9 / TC-N-09
    with caplog.at_level(logging.WARNING):
        wrong = login(client, password="test-only-wrong-password")
        unknown = login(client, email="nobody@example.com")

    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json() == login_failed_body()
    assert user_row(db, u2).failed_login_count == 1
    assert "set-cookie" not in wrong.headers

    records = [r for r in caplog.records if r.getMessage() == "login failed"]
    assert [(r.__dict__["user"], r.__dict__["operation"], r.__dict__["code"]) for r in records] == [
        (str(u2), "login", "E-LOGIN-FAILED"),
        ("n***@example.com", "login", "E-LOGIN-FAILED"),
    ]
    logged = caplog.text
    for secret in ("sato.kenta@example.com", "nobody@example.com", PASSWORD, "wrong-password"):
        assert secret not in logged


def test_fifth_failure_locks_then_unlocks_after_15_minutes(
    client: TestClient, db: Connection, u2: uuid.UUID, clock: Clock
) -> None:
    # TC-01-04, TC-01-05
    clock.now = NOW.replace(hour=1, minute=0, second=0)
    for _ in range(5):
        assert login(client, password="test-only-wrong-password").status_code == 401
    fifth_failure = clock.now

    clock.advance(seconds=10)
    locked = login(client)
    assert locked.status_code == 429
    assert locked.json()["error"]["code"] == "E-LOGIN-LOCKED"
    row = user_row(db, u2)
    assert row.locked_until == fifth_failure + datetime.timedelta(minutes=15)
    assert row.failed_login_count == 0

    clock.now = fifth_failure + datetime.timedelta(minutes=15, seconds=1)
    assert login(client).status_code == 200
    assert user_row(db, u2).locked_until is None


def test_idle_for_more_than_7_days_is_logged_out(
    client: TestClient, db: Connection, u2: uuid.UUID, clock: Clock
) -> None:
    # TC-01-06 (API-03 until API-24 exists)
    assert login(client).status_code == 200
    clock.advance(days=7, seconds=1)

    response = client.get("/api/v1/me")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "E-UNAUTHORIZED"
    assert 'session=""' in response.headers["set-cookie"]
    assert "Max-Age=0" in response.headers["set-cookie"]


def test_activity_within_7_days_slides_the_login_state(
    client: TestClient, db: Connection, u2: uuid.UUID, clock: Clock
) -> None:
    # TC-01-06 comparison: 7 days less 1 second later is still logged in, and slides
    assert login(client).status_code == 200
    clock.advance(days=7, seconds=-1)

    response = client.get("/api/v1/me")

    assert response.status_code == 200
    assert response.json()["user"]["id"] == str(u2)
    assert "Max-Age=604800" in response.headers["set-cookie"]
    last_activity = db.execute(
        text("SELECT last_activity_at FROM auth_sessions WHERE user_id = :id"), {"id": u2}
    ).scalar_one()
    assert last_activity == clock.now


def test_inactive_user_cannot_log_in(client: TestClient, db: Connection, seed: SeedBase) -> None:
    # TC-01-07
    u7 = seed.users["U7"]
    set_password(db, u7, "test-only-password-U7")
    db.execute(text("UPDATE users SET is_active = false WHERE id = :id"), {"id": u7})

    response = login(client, "nakamura@example.com", "test-only-password-U7")

    assert response.status_code == 401
    assert response.json() == login_failed_body()
    assert user_row(db, u7).failed_login_count == 0


def test_inactive_user_loses_the_login_state(
    client: TestClient, db: Connection, u2: uuid.UUID
) -> None:
    # 05 §0.2 (3), AC-17-8
    assert login(client).status_code == 200
    db.execute(text("UPDATE users SET is_active = false WHERE id = :id"), {"id": u2})

    assert client.get("/api/v1/me").status_code == 401


def test_logout_revokes_and_the_old_cookie_no_longer_works(
    client: TestClient, db: Connection, u2: uuid.UUID
) -> None:
    # TC-01-08, TC-01-09
    assert login(client).status_code == 200
    old_cookie = client.cookies["session"]

    response = client.post("/api/v1/auth/logout", headers=FETCH)

    assert response.status_code == 204
    assert "Max-Age=0" in response.headers["set-cookie"]
    revoked_at = db.execute(
        text("SELECT revoked_at FROM auth_sessions WHERE user_id = :id"), {"id": u2}
    ).scalar_one()
    assert revoked_at == NOW

    client.cookies.set("session", old_cookie, path="/api")
    after = client.get("/api/v1/me")
    assert after.status_code == 401
    assert after.json()["error"]["code"] == "E-UNAUTHORIZED"


@pytest.fixture(params=[True, False], ids=["secure", "not-secure"])
def cookie_secure(
    request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch
) -> Iterator[bool]:
    """COOKIE_SECURE for one test. The cached settings are read again on the way in and on the
    way out, so the value never reaches another test."""
    with monkeypatch.context() as patched:
        patched.setenv("COOKIE_SECURE", str(request.param).lower())
        get_settings.cache_clear()
        yield request.param
    get_settings.cache_clear()


def test_cookie_secure_follows_the_setting(
    client: TestClient, u2: uuid.UUID, cookie_secure: bool
) -> None:
    # TC-C-05 (05 §0.2): Secure on the cookie API-01 sets, and on the one logout (API-02) clears,
    # follows COOKIE_SECURE; a browser may keep a Secure cookie that a clearing without it names
    assert get_settings().cookie_secure is cookie_secure

    set_cookie = login(client).headers["set-cookie"]
    cleared = client.post("/api/v1/auth/logout", headers=FETCH).headers["set-cookie"]

    assert set_cookie.startswith("session=") and cleared.startswith("session=")
    assert ("Secure" in set_cookie) is cookie_secure
    assert ("Secure" in cleared) is cookie_secure


def test_logout_without_a_valid_cookie_is_still_204(client: TestClient) -> None:
    # API-02 step 1
    client.cookies.set("session", "not-a-token", path="/api")
    assert client.post("/api/v1/auth/logout", headers=FETCH).status_code == 204


def test_me_without_a_cookie_is_401(client: TestClient) -> None:
    response = client.get("/api/v1/me")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "E-UNAUTHORIZED"


def test_login_validation_and_csrf(client: TestClient, db: Connection, u2: uuid.UUID) -> None:
    # TC-01-10
    empty = login(client, password="")
    assert empty.status_code == 400
    assert empty.json()["error"]["details"] == [{"field": "password", "rule": "required"}]

    no_header = client.post(
        "/api/v1/auth/login", json={"email": "sato.kenta@example.com", "password": "x"}
    )
    assert no_header.status_code == 403
    assert no_header.json()["error"]["code"] == "E-CSRF"
    assert user_row(db, u2).failed_login_count == 0


def test_login_deletes_ended_login_states(
    client: TestClient, db: Connection, u2: uuid.UUID, seed: SeedBase
) -> None:
    # TC-01-11 (JOB-01)
    u1 = seed.users["U1"]
    for last_activity, revoked in [
        (NOW, NOW),  # revoked
        (NOW - datetime.timedelta(days=8), None),  # idle for 8 days
        (NOW, None),  # still valid
    ]:
        db.execute(
            text(
                "INSERT INTO auth_sessions (user_id, last_activity_at, revoked_at)"
                " VALUES (:u, :a, :r)"
            ),
            {"u": u1, "a": last_activity, "r": revoked},
        )

    assert login(client).status_code == 200

    rows = db.execute(text("SELECT user_id, revoked_at FROM auth_sessions")).all()
    assert sorted((str(r.user_id), r.revoked_at) for r in rows) == sorted(
        [(str(u1), None), (str(u2), None)]
    )


def test_initial_users_can_log_in_with_their_temporary_password(
    client: TestClient, db: Connection
) -> None:
    # TC-02-01, API-01 part (task 10 registered the roster through FN-02)
    roster = {
        "users": [
            {
                "name": f"利用者 {i}",
                "email": f"user{i}@example.com",
                "isPm": i == 1,
                "isAdmin": i == 6,
                "callNames": [f"利用者{i}さん"],
                "temporaryPassword": f"test-only-temporary-{i:02d}",
            }
            for i in range(1, 9)
        ]
    }
    with Session(bind=db, join_transaction_mode="create_savepoint") as s:
        register_initial_users(s, InitialUsersInput.model_validate(roster))
        s.commit()

    for i in range(1, 9):
        response = login(client, f"user{i}@example.com", f"test-only-temporary-{i:02d}")
        assert response.status_code == 200
        assert response.json()["user"]["mustChangePassword"] is True
