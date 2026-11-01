"""API-27 利用者の追加, API-29 役割の付け外し, API-30 仮パスワードの再発行,
API-31 会議での呼ばれ方の変更 against the database (07 TC-17-01・03・05・06・10・11・12,
TC-23-01〜03, TC-U-14; Scope 2, F-17, F-23). API-28 and API-32 are in test_user_active.py.
U6 is the only system administrator in SEED-BASE (07 §0.4)."""

import datetime
import logging
import uuid
from collections.abc import Iterator
from typing import Any

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, text
from sqlalchemy.exc import IntegrityError

from tests.api_client import FETCH, As, Clock, confirm, login, todo
from tests.integration.test_extract import Ai, extract, item, result
from tests.seed import SeedBase

FORBIDDEN = {"error": {"code": "E-FORBIDDEN", "message": "forbidden", "details": []}}
NOT_FOUND = {"error": {"code": "E-NOT-FOUND", "message": "no such user", "details": []}}


def add_user(client: TestClient, **body: Any) -> httpx2.Response:
    return client.post("/api/v1/admin/users", json=body, headers=FETCH)


def set_roles(client: TestClient, user_id: Any, is_pm: bool, is_admin: bool) -> httpx2.Response:
    url = f"/api/v1/admin/users/{user_id}/roles"
    return client.put(url, json={"isPm": is_pm, "isAdmin": is_admin}, headers=FETCH)


def set_call_names(client: TestClient, user_id: Any, names: list[str]) -> httpx2.Response:
    url = f"/api/v1/admin/users/{user_id}/call-names"
    return client.put(url, json={"callNames": names}, headers=FETCH)


def rules(response: httpx2.Response) -> list[tuple[str, str]]:
    assert response.status_code == 400, response.json()
    error = response.json()["error"]
    assert error["code"] == "E-VALIDATION"
    return [(d["field"], d["rule"]) for d in error["details"]]


def call_names(db: Connection, user_id: Any) -> list[str]:
    query = text("SELECT call_name FROM user_call_names WHERE user_id = :u ORDER BY created_at, id")
    return list(db.execute(query, {"u": user_id}).scalars())


# --- API-27 利用者の追加 ---


def test_add_user_who_logs_in_with_the_temporary_password(
    as_: As, db: Connection, client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    # TC-17-01 (AC-17-1, R-17-3): a 16-character temporary password, returned once; the first
    # login must change it. N-08 / R-23-2: it is in no log and only its hash is stored
    caplog.set_level(logging.DEBUG)
    response = add_user(
        as_("U6"),
        name="  渡辺 健  ",
        email="  Watanabe@Example.com ",
        callNames=["渡辺さん", "ナベさん"],
    )

    assert response.status_code == 201
    body = response.json()
    password = body["temporaryPassword"]
    assert len(password) == 16
    assert body["user"] == {
        "id": body["user"]["id"],
        "name": "渡辺 健",
        "email": "watanabe@example.com",
        "isPm": False,
        "isAdmin": False,
        "isActive": True,
        "mustChangePassword": True,
        "callNames": ["渡辺さん", "ナベさん"],
    }
    assert call_names(db, body["user"]["id"]) == ["渡辺さん", "ナベさん"]
    stored = db.execute(
        text("SELECT password_hash FROM users WHERE email = 'watanabe@example.com'")
    )
    assert password not in stored.scalar_one()
    assert password not in caplog.text

    client.cookies.clear()
    logged_in = login(client, "watanabe@example.com", password)
    assert logged_in.status_code == 200
    assert logged_in.json()["user"]["mustChangePassword"] is True


def test_each_added_user_gets_another_password(as_: As) -> None:
    client = as_("U6")
    first = add_user(client, name="A", email="a@example.com").json()["temporaryPassword"]
    second = add_user(client, name="B", email="b@example.com").json()["temporaryPassword"]
    assert first != second


def test_a_taken_address_is_refused_whatever_its_case(as_: As, db: Connection) -> None:
    # TC-17-03 (AC-17-3, R-17-2): U2's address in upper case
    response = add_user(as_("U6"), name="佐藤 健太（二人目）", email="SATO.KENTA@EXAMPLE.COM")

    assert response.status_code == 409
    assert response.json()["error"] == {
        "code": "E-EMAIL-TAKEN",
        "message": "the e-mail address is taken",
        "details": [{"field": "email", "rule": "taken"}],
    }
    assert db.execute(text("SELECT count(*) FROM users")).scalar_one() == 8


@pytest.mark.parametrize(
    ("body", "expected"),
    [
        ({"name": "  ", "email": "x@example.com"}, [("name", "required")]),  # TC-17-10
        ({"email": "x@example.com"}, [("name", "required")]),
        ({"name": "X", "email": ""}, [("email", "required")]),  # R-17-6
        ({"name": "X", "email": "x.example.com"}, [("email", "format")]),
        ({"name": "X", "email": "x@@example.com"}, [("email", "format")]),
        ({"name": "あ" * 101, "email": "x@example.com"}, [("name", "max_length")]),
        (
            {"name": "X", "email": "x@example.com", "callNames": ["A", "A"]},
            [("callNames", "duplicate")],
        ),
        (
            {"name": "X", "email": "x@example.com", "callNames": [" "]},
            [("callNames[0]", "required")],
        ),
        (
            {"name": "X", "email": "x@example.com", "callNames": ["あ" * 51]},
            [("callNames[0]", "max_length")],
        ),
        (
            {"name": "X", "email": "x@example.com", "callNames": [f"N{n}" for n in range(11)]},
            [("callNames", "max_items")],
        ),
    ],
)
def test_add_user_validation(
    as_: As, db: Connection, body: dict[str, Any], expected: list[tuple[str, str]]
) -> None:
    assert rules(add_user(as_("U6"), **body)) == expected
    assert db.execute(text("SELECT count(*) FROM users")).scalar_one() == 8


# --- API-29 役割の付け外し ---


def test_roles_are_set(as_: As, db: Connection, seed: SeedBase, clock: Clock) -> None:
    # F-17 正常フロー 3: U2 becomes PM and administrator, then PM only
    client, u2 = as_("U6"), seed.users["U2"]

    first = set_roles(client, u2, True, True).json()["user"]
    assert (first["isPm"], first["isAdmin"]) == (True, True)
    second = set_roles(client, u2, True, False).json()["user"]
    assert (second["isPm"], second["isAdmin"]) == (True, False)
    row = db.execute(text("SELECT is_pm, is_admin FROM users WHERE id = :u"), {"u": u2}).one()
    assert tuple(row) == (True, False)


def test_same_roles_change_nothing(as_: As, db: Connection, seed: SeedBase, clock: Clock) -> None:
    # 05 §0.8 (Q27)
    query = text("SELECT updated_at FROM users WHERE id = :u")
    before = db.execute(query, {"u": seed.users["U1"]}).scalar_one()
    clock.advance(minutes=5)

    assert set_roles(as_("U6"), seed.users["U1"], True, False).status_code == 200

    assert db.execute(query, {"u": seed.users["U1"]}).scalar_one() == before


def test_the_last_administrator_keeps_the_role(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-17-05 (AC-17-4, R-17-4): U6 is the only active administrator
    response = set_roles(as_("U6"), seed.users["U6"], False, False)

    assert response.status_code == 409
    assert response.json()["error"] == {
        "code": "E-LAST-ADMIN",
        "message": "no active system administrator would be left",
        "details": [{"field": "isAdmin", "rule": "last_admin"}],
    }
    query = text("SELECT is_admin FROM users WHERE id = :u")
    assert db.execute(query, {"u": seed.users["U6"]}).scalar_one() is True


def test_an_administrator_may_step_down_when_another_remains(as_: As, seed: SeedBase) -> None:
    client = as_("U6")
    assert set_roles(client, seed.users["U2"], False, True).status_code == 200

    assert set_roles(client, seed.users["U6"], False, False).status_code == 200


# --- API-31 会議での呼ばれ方の変更 ---


def test_call_names_are_replaced(as_: As, db: Connection, seed: SeedBase, clock: Clock) -> None:
    # R-17-7: the list sent replaces the current one; the kept name keeps its row. SEED-BASE's rows
    # carry the database's time, so the test clock is moved past it to add the new name after
    clock.now = datetime.datetime.now(datetime.UTC) + datetime.timedelta(days=1)
    client, u5 = as_("U6"), seed.users["U5"]
    kept = db.execute(
        text("SELECT id FROM user_call_names WHERE user_id = :u AND call_name = '山本さん'"),
        {"u": u5},
    ).scalar_one()

    response = set_call_names(client, u5, [" 山本さん ", "なおき"])

    assert response.json()["user"]["callNames"] == ["山本さん", "なおき"]
    assert call_names(db, u5) == ["山本さん", "なおき"]
    rows = db.execute(
        text("SELECT id FROM user_call_names WHERE user_id = :u AND call_name = '山本さん'"),
        {"u": u5},
    )
    assert rows.scalar_one() == kept
    assert set_call_names(client, u5, []).json()["user"]["callNames"] == []


def test_new_call_name_is_used_by_later_extractions_only(
    as_: As, db: Connection, seed: SeedBase, ai_on: Ai
) -> None:
    # TC-17-11 (AC-17-10, R-17-7): once U5 is also 「なおき」, the AI's 「なおき」 is U5; U5's
    # confirmed ToDo keeps its assignee
    u1, u5, m1 = seed.users["U1"], seed.users["U5"], seed.meetings["M1"]
    confirm(as_("U1"), m1, [todo(u5, "確定済みの ToDo")])
    ai_on.returns(result(item("todo", "見積もりを作る", "なおき")))
    before = extract(as_("U1"), m1).json()["candidates"][0]["assigneeId"]

    set_call_names(as_("U6"), u5, ["山本さん", "なおき"])
    after = extract(as_("U1"), m1).json()["candidates"][0]["assigneeId"]

    assert (before, after) == (None, str(u5))
    query = text("SELECT assignee_id FROM items WHERE content = '確定済みの ToDo'")
    assert db.execute(query).scalar_one() == u5
    assert u1 != u5


@pytest.mark.parametrize(
    ("names", "expected"),
    [
        ([f"N{n}" for n in range(11)], [("callNames", "max_items")]),  # TC-U-14
        (["A", " A "], [("callNames", "duplicate")]),
        (["  "], [("callNames[0]", "required")]),
        (["あ" * 51], [("callNames[0]", "max_length")]),
    ],
)
def test_call_names_validation(
    as_: As, db: Connection, seed: SeedBase, names: list[str], expected: list[tuple[str, str]]
) -> None:
    assert rules(set_call_names(as_("U6"), seed.users["U5"], names)) == expected
    assert call_names(db, seed.users["U5"]) == ["山本さん", "ヤマちゃん"]


def test_call_name_is_unique_per_user(db: Connection, seed: SeedBase) -> None:
    # TC-U-14 (T-02 UNIQUE): the same user cannot have the same call name twice
    query = text("INSERT INTO user_call_names (user_id, call_name) VALUES (:u, '山本さん')")
    with pytest.raises(IntegrityError), db.begin_nested():
        db.execute(query, {"u": seed.users["U5"]})
    # R-17-7: two people may share one; the extraction then leaves it 担当者不明
    db.execute(query, {"u": seed.users["U4"]})


# --- shared ---


@pytest.mark.parametrize("who", ["U1", "U2"])
def test_only_administrators(as_: As, db: Connection, seed: SeedBase, who: str) -> None:
    # TC-17-06 (AC-17-5) on API-27, 29 and 31: U1 is PM, U2 has no role
    client, u2 = as_(who), seed.users["U2"]

    answers = [
        add_user(client, name="X", email="x@example.com"),
        set_roles(client, u2, True, True),
        set_call_names(client, u2, ["X"]),
    ]

    assert [a.json() for a in answers] == [FORBIDDEN] * 3
    assert db.execute(text("SELECT count(*) FROM users")).scalar_one() == 8
    assert call_names(db, u2) == ["佐藤さん", "健太くん"]


def test_unknown_user_is_404(as_: As) -> None:
    # TC-17-12 on API-29 and 31
    client, missing = as_("U6"), uuid.uuid4()

    assert set_roles(client, missing, True, False).json() == NOT_FOUND
    assert set_call_names(client, missing, ["X"]).json() == NOT_FOUND


def test_writes_need_the_csrf_header(as_: As, db: Connection, seed: SeedBase) -> None:
    client, u2 = as_("U6"), seed.users["U2"]

    answers = [
        client.post("/api/v1/admin/users", json={"name": "X", "email": "x@example.com"}),
        client.put(f"/api/v1/admin/users/{u2}/roles", json={"isPm": True, "isAdmin": True}),
        client.put(f"/api/v1/admin/users/{u2}/call-names", json={"callNames": []}),
    ]

    assert [a.json()["error"]["code"] for a in answers] == ["E-CSRF"] * 3


@pytest.fixture
def ai_on(client: TestClient, db: Connection) -> Iterator[Ai]:
    """AI extraction enabled with the fake SDK of test_extract.py (TC-17-11 only)."""
    db.execute(text("UPDATE system_settings SET ai_extraction_enabled = true"))
    yield Ai()


# --- API-30 仮パスワードの再発行 (task 34, F-23) ---


def reissue(client: TestClient, user_id: Any) -> httpx2.Response:
    return client.post(f"/api/v1/admin/users/{user_id}/temporary-password", headers=FETCH)


def test_reissue_replaces_the_password_and_ends_every_login(
    as_: As, db: Connection, client: TestClient, seed: SeedBase, caplog: pytest.LogCaptureFixture
) -> None:
    # TC-23-01 (AC-23-1, R-23-1, Q6): U2 is logged in; after the reissue the old password and
    # the old cookie are refused, the temporary one logs in and must be changed. A locked-out
    # count is reset. N-08 / R-23-2: the password is in no log
    caplog.set_level(logging.DEBUG)
    u2 = seed.users["U2"]
    as_("U2")
    old_cookie = client.cookies.get("session")
    db.execute(text("UPDATE users SET failed_login_count = 4 WHERE id = :u"), {"u": u2})

    response = reissue(as_("U6"), u2)

    assert response.status_code == 200
    password = response.json()["temporaryPassword"]
    assert response.json() == {"temporaryPassword": password}
    assert len(password) == 16
    assert password not in caplog.text
    row = db.execute(
        text(
            "SELECT must_change_password, failed_login_count, locked_until FROM users WHERE id = :u"
        ),
        {"u": u2},
    ).one()
    assert tuple(row) == (True, 0, None)
    revoked = db.execute(
        text("SELECT count(*) FROM auth_sessions WHERE user_id = :u AND revoked_at IS NULL"),
        {"u": u2},
    )
    assert revoked.scalar_one() == 0

    client.cookies.clear()
    assert login(client, "sato.kenta@example.com", "test-only-password-U2").status_code == 401
    logged_in = login(client, "sato.kenta@example.com", password)
    assert logged_in.status_code == 200
    assert logged_in.json()["user"]["mustChangePassword"] is True
    client.cookies.clear()
    client.cookies.set("session", old_cookie or "", path="/api")
    assert client.get("/api/v1/me/todos").status_code == 401


def test_only_administrators_reissue(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-23-02 (AC-23-2): U1 is PM, U3 has no role; U2's password stays
    query = text("SELECT password_hash FROM users WHERE id = :u")
    before = db.execute(query, {"u": seed.users["U2"]}).scalar_one()

    for who in ("U1", "U3"):
        assert reissue(as_(who), seed.users["U2"]).json() == FORBIDDEN

    assert db.execute(query, {"u": seed.users["U2"]}).scalar_one() == before


def test_an_inactive_user_gets_no_reissue(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-23-03 (AC-23-3, R-23-3): U7 is inactive; the password stays
    u7 = seed.users["U7"]
    db.execute(text("UPDATE users SET is_active = false WHERE id = :u"), {"u": u7})
    query = text("SELECT password_hash, must_change_password FROM users WHERE id = :u")
    before = db.execute(query, {"u": u7}).one()

    response = reissue(as_("U6"), u7)

    assert response.status_code == 409
    assert response.json()["error"] == {
        "code": "E-USER-INACTIVE",
        "message": "the user is inactive",
        "details": [],
    }
    assert db.execute(query, {"u": u7}).one() == before


def test_reissue_for_an_unknown_user_or_without_the_header(as_: As, seed: SeedBase) -> None:
    # TC-17-12 on API-30, and CSRF
    client = as_("U6")

    assert reissue(client, uuid.uuid4()).json() == NOT_FOUND
    no_header = client.post(f"/api/v1/admin/users/{seed.users['U2']}/temporary-password")
    assert no_header.json()["error"]["code"] == "E-CSRF"
