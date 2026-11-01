"""API-28 and API-32 against the database (07 TC-17-02・04・06・07・08・09・12, the Scope 1 rows).
API-27, 29 and 31 are in test_admin_users.py. U6 is the only system administrator in SEED-BASE
(07 §0.4).
Passwords are fictional test values (N-08)."""

import uuid
from typing import Any

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, text

from tests.api_client import EMAILS, FETCH, As, Clock, confirm, login, set_password, todo
from tests.seed import SeedBase

FORBIDDEN = {"error": {"code": "E-FORBIDDEN", "message": "forbidden", "details": []}}


def set_active(client: TestClient, user_id: Any, active: bool) -> httpx2.Response:
    url = f"/api/v1/admin/users/{user_id}/active"
    return client.put(url, json={"active": active}, headers=FETCH)


def is_active(db: Connection, user_id: uuid.UUID) -> bool:
    query = text("SELECT is_active FROM users WHERE id = :u")
    active: bool = db.execute(query, {"u": user_id}).scalar_one()
    return active


def test_admin_lists_every_user(as_: As, db: Connection, seed: SeedBase) -> None:
    # API-32: by name, inactive included, with the call names in the order they were added
    # (Scope 2, S-11.E-09). mustChangePassword is S-11's 「有効（初回ログイン前）」
    db.execute(text("UPDATE users SET is_active = false WHERE id = :u"), {"u": seed.users["U7"]})
    db.execute(
        text("UPDATE users SET must_change_password = true WHERE id = :u"),
        {"u": seed.users["U8"]},
    )

    users = as_("U6").get("/api/v1/admin/users").json()["users"]

    assert [u["name"] for u in users][:3] == ["伊藤 翔", "高橋 彩", "佐藤 めぐみ"]
    assert len(users) == 8
    by_name = {u["name"]: u for u in users}
    assert by_name["伊藤 翔"] == {
        "id": str(seed.users["U6"]),
        "name": "伊藤 翔",
        "email": "ito@example.com",
        "isPm": False,
        "isAdmin": True,
        "isActive": True,
        "mustChangePassword": False,
        "callNames": ["伊藤さん"],
    }
    assert by_name["田中 大輔"]["callNames"] == ["田中さん", "大輔さん"]
    assert by_name["中村 美咲"]["isActive"] is False
    assert by_name["高橋 彩"]["mustChangePassword"] is True
    assert by_name["田中 大輔"]["isPm"] is True


def test_deactivated_user_cannot_log_in_and_their_todos_stay(
    as_: As, db: Connection, seed: SeedBase, client: TestClient
) -> None:
    # TC-17-02 (AC-17-2), TC-17-07 (AC-17-6, R-00-4)
    u7 = seed.users["U7"]
    confirm(as_("U1"), seed.meetings["M1"], [todo(u7, "A"), todo(u7, "B")])

    response = set_active(as_("U6"), u7, False)

    assert response.status_code == 200
    assert response.json()["user"]["isActive"] is False
    assert not is_active(db, u7)
    set_password(db, u7, "test-only-password-U7")
    failed = login(client, EMAILS["U7"], "test-only-password-U7")
    assert failed.json()["error"]["code"] == "E-LOGIN-FAILED"
    assignees = db.execute(text("SELECT DISTINCT assignee_id FROM items")).scalars().all()
    assert assignees == [u7]
    todos = as_("U1").get(f"/api/v1/meetings/{seed.meetings['M1']}/items").json()["todos"]
    assert {t["assignee"]["isActive"] for t in todos} == {False}


def test_last_admin_cannot_be_deactivated(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-17-04 (AC-17-4, R-17-4): U6 is the only active system administrator
    response = set_active(as_("U6"), seed.users["U6"], False)

    assert response.status_code == 409
    assert response.json()["error"] == {
        "code": "E-LAST-ADMIN",
        "message": "no active system administrator would be left",
        "details": [{"field": "active", "rule": "last_admin"}],
    }
    assert is_active(db, seed.users["U6"])


def test_an_admin_may_deactivate_themselves_when_another_remains(
    as_: As, db: Connection, seed: SeedBase
) -> None:
    # API-28 step 5
    db.execute(text("UPDATE users SET is_admin = true WHERE id = :u"), {"u": seed.users["U1"]})

    assert set_active(as_("U6"), seed.users["U6"], False).status_code == 200
    assert not is_active(db, seed.users["U6"])


def test_inactive_admin_does_not_count(as_: As, db: Connection, seed: SeedBase) -> None:
    # R-17-4 counts active administrators only
    db.execute(
        text("UPDATE users SET is_admin = true, is_active = false WHERE id = :u"),
        {"u": seed.users["U1"]},
    )

    assert set_active(as_("U6"), seed.users["U6"], False).status_code == 409


@pytest.mark.parametrize("who", ["U1", "U2"])
def test_only_admins(as_: As, db: Connection, seed: SeedBase, who: str) -> None:
    # TC-17-06 (AC-17-5): a PM and a member
    client = as_(who)

    answers = [client.get("/api/v1/admin/users"), set_active(client, seed.users["U7"], False)]

    assert [a.json() for a in answers] == [FORBIDDEN, FORBIDDEN]
    assert is_active(db, seed.users["U7"])


def test_reactivated_user_logs_in_again(
    as_: As, db: Connection, seed: SeedBase, client: TestClient
) -> None:
    # TC-17-08 (AC-17-7)
    u7 = seed.users["U7"]
    db.execute(text("UPDATE users SET is_active = false WHERE id = :u"), {"u": u7})

    assert set_active(as_("U6"), u7, True).status_code == 200

    set_password(db, u7, "test-only-password-U7")
    client.cookies.clear()
    assert login(client, EMAILS["U7"], "test-only-password-U7").status_code == 200


def test_deactivation_ends_the_login_at_once(
    as_: As, db: Connection, seed: SeedBase, client: TestClient
) -> None:
    # TC-17-09 (AC-17-8, R-00-4): U7's saved cookie is refused on the next request, and the
    # answer carries nothing of the meetings
    session_id = confirm(as_("U1"), seed.meetings["M1"]).json()["sessionId"]
    as_("U7")
    cookie = client.cookies.get("session")
    as_("U6")
    assert set_active(client, seed.users["U7"], False).status_code == 200

    client.cookies.clear()
    client.cookies.set("session", cookie or "", path="/api")
    answers = [
        client.get("/api/v1/me/todos"),
        client.get(f"/api/v1/meetings/{seed.meetings['M1']}"),
        client.get(f"/api/v1/sessions/{session_id}"),
    ]

    assert [a.status_code for a in answers] == [401, 401, 401]
    assert {a.json()["error"]["code"] for a in answers} == {"E-UNAUTHORIZED"}
    assert all("プロダクト定例" not in a.text for a in answers)


def test_unknown_user(as_: As) -> None:
    # TC-17-12
    response = set_active(as_("U6"), uuid.uuid4(), False)
    assert (response.status_code, response.json()["error"]["code"]) == (404, "E-NOT-FOUND")


def test_same_state_changes_nothing(as_: As, db: Connection, seed: SeedBase, clock: Clock) -> None:
    # 05 §0.8 (Q27): updated_at stays
    query = text("SELECT updated_at FROM users WHERE id = :u")
    before = db.execute(query, {"u": seed.users["U7"]}).scalar_one()
    clock.advance(minutes=5)

    assert set_active(as_("U6"), seed.users["U7"], True).status_code == 200
    assert db.execute(query, {"u": seed.users["U7"]}).scalar_one() == before


def test_change_needs_the_csrf_header(as_: As, seed: SeedBase) -> None:
    url = f"/api/v1/admin/users/{seed.users['U7']}/active"
    response = as_("U6").put(url, json={"active": False})
    assert response.json()["error"]["code"] == "E-CSRF"
