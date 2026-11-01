"""F-04 アクセス制御・F-05 会議体と参加者 against the database (07 §2.4 TC-04-*, §2.5 TC-05-*,
TC-U-06). The ToDo items are confirmed through API-20 and changed through API-25; TC-04-01's and
TC-04-02's sessions and items are in test_session_read.py and test_items.py. Passwords are
fictional test values (N-08).
"""

import uuid
from typing import Any

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, text
from sqlalchemy.exc import IntegrityError

from tests.api_client import FETCH, As, Clock, candidate, confirm, create_draft, todo
from tests.seed import SeedBase


def create(client: TestClient, name: str, ids: list[Any]) -> httpx2.Response:
    body = {"name": name, "participantIds": [str(i) for i in ids]}
    return client.post("/api/v1/meetings", json=body, headers=FETCH)


def replace(client: TestClient, meeting_id: Any, ids: list[Any]) -> httpx2.Response:
    body = {"participantIds": [str(i) for i in ids]}
    url = f"/api/v1/meetings/{meeting_id}/participants"
    return client.put(url, json=body, headers=FETCH)


def validation(rule: str, field: str = "participantIds") -> dict[str, Any]:
    return {
        "error": {
            "code": "E-VALIDATION",
            "message": "request validation failed",
            "details": [{"field": field, "rule": rule}],
        }
    }


FORBIDDEN = {"error": {"code": "E-FORBIDDEN", "message": "forbidden", "details": []}}


def members(db: Connection, meeting_id: uuid.UUID) -> set[uuid.UUID]:
    rows = db.execute(
        text("SELECT user_id FROM meeting_participants WHERE meeting_id = :m"), {"m": meeting_id}
    )
    return set(rows.scalars())


def test_users_for_choosing(as_: As, db: Connection, seed: SeedBase) -> None:
    # API-05: everyone, inactive included, by name in Japanese order; no address, role or call name
    db.execute(text("UPDATE users SET is_active = false WHERE id = :u"), {"u": seed.users["U7"]})

    users = as_("U2").get("/api/v1/users").json()["users"]

    # ICU's Japanese order (hiragana before kanji); code point order would start with 中村
    assert [u["name"] for u in users] == [
        "伊藤 翔",
        "高橋 彩",
        "佐藤 めぐみ",
        "佐藤 健太",
        "山本 直樹",
        "中村 美咲",
        "田中 大輔",
        "鈴木 一郎",
    ]
    assert {u["name"]: u["isActive"] for u in users}["中村 美咲"] is False
    assert set(users[0]) == {"id", "name", "isActive"}


def test_participant_sees_the_meeting(as_: As, seed: SeedBase) -> None:
    # TC-04-01, API-07 part
    response = as_("U4").get(f"/api/v1/meetings/{seed.meetings['M1']}")

    assert response.status_code == 200
    meeting = response.json()["meeting"]
    assert meeting["name"] == "プロダクト定例" and meeting["endedAt"] is None
    assert len(meeting["participants"]) == 8
    assert meeting["participants"][0] == {
        "id": str(seed.users["U6"]),
        "name": "伊藤 翔",
        "isActive": True,
    }


@pytest.mark.parametrize("who", ["U4", "U6"])
def test_non_participant_and_unknown_id_get_the_same_403(as_: As, seed: SeedBase, who: str) -> None:
    # TC-04-02 (U4, a member), TC-04-05 (U6, a system administrator): API-07 part
    client = as_(who)
    answers = [
        client.get(f"/api/v1/meetings/{meeting_id}")
        for meeting_id in [seed.meetings["M3"], uuid.uuid4(), "not-a-uuid"]
    ]

    assert [a.status_code for a in answers] == [403, 403, 403]
    assert all(a.json() == FORBIDDEN for a in answers)


def test_my_meetings_lists_only_mine(as_: As, seed: SeedBase) -> None:
    # TC-04-04, API-06 part; by name in Japanese order
    meetings = as_("U4").get("/api/v1/meetings").json()["meetings"]

    assert [m["name"] for m in meetings] == ["プロダクト定例", "全体会"]
    assert meetings[1] == {
        "id": str(seed.meetings["M2"]),
        "name": "全体会",
        "endedAt": None,
        "participantCount": 8,
        "openTodoCount": 0,
        "overdueTodoCount": 0,
        "unresolvedOpenCount": 0,
    }


def test_pm_creates_a_meeting(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-05-01
    u1, u3 = seed.users["U1"], seed.users["U3"]

    response = create(as_("U1"), "  新機能打ち合わせ　", [u1, u3])

    assert response.status_code == 201
    meeting = response.json()["meeting"]
    assert meeting["name"] == "新機能打ち合わせ"
    assert [p["name"] for p in meeting["participants"]] == ["佐藤 めぐみ", "田中 大輔"]
    assert members(db, uuid.UUID(meeting["id"])) == {u1, u3}
    assert "新機能打ち合わせ" in [
        m["name"] for m in as_("U3").get("/api/v1/meetings").json()["meetings"]
    ]
    assert "新機能打ち合わせ" not in [
        m["name"] for m in as_("U2").get("/api/v1/meetings").json()["meetings"]
    ]


def test_member_cannot_create_or_change_participants(
    as_: As, db: Connection, seed: SeedBase
) -> None:
    # TC-05-02
    client = as_("U2")
    before = members(db, seed.meetings["M1"])

    assert create(client, "定例", [seed.users["U2"]]).json() == FORBIDDEN
    assert replace(client, seed.meetings["M1"], [seed.users["U2"]]).json() == FORBIDDEN
    assert members(db, seed.meetings["M1"]) == before
    assert db.execute(text("SELECT count(*) FROM meetings")).scalar() == 3


@pytest.mark.parametrize(
    ("name", "ids", "expected"),
    [
        ("　 ", ["U1"], validation("required", "name")),  # TC-05-03 (a)
        ("x" * 101, ["U1"], validation("max_length", "name")),
        ("定例", [], validation("min_items")),  # TC-05-03 (b)
        ("定例", ["U1", "U1"], validation("duplicate")),
        ("定例", ["unknown"], validation("unknown_user")),
        ("定例", ["U7"], validation("inactive_user")),  # TC-05-07
    ],
)
def test_create_validation(
    as_: As, db: Connection, seed: SeedBase, name: str, ids: list[str], expected: dict[str, Any]
) -> None:
    db.execute(text("UPDATE users SET is_active = false WHERE id = :u"), {"u": seed.users["U7"]})
    users = seed.users | {"unknown": uuid.uuid4()}

    response = create(as_("U1"), name, [users[i] for i in ids])

    assert response.status_code == 400
    assert response.json() == expected
    assert db.execute(text("SELECT count(*) FROM meetings")).scalar() == 3


def test_participants_cannot_be_emptied(as_: As, seed: SeedBase) -> None:
    # TC-05-04
    assert replace(as_("U1"), seed.meetings["M1"], []).json() == validation("min_items")


def test_admin_manages_a_meeting_they_are_not_in(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-05-05, TC-05-06 (API-07 for the contents until API-22 exists)
    m3 = seed.meetings["M3"]
    client = as_("U6")

    listed = {m["name"]: m for m in client.get("/api/v1/admin/meetings").json()["meetings"]}
    assert listed["通知告知打ち合わせ"]["isParticipant"] is False
    assert listed["プロダクト定例"]["isParticipant"] is True
    assert set(listed["通知告知打ち合わせ"]) == {
        "id",
        "name",
        "endedAt",
        "participants",
        "isParticipant",
    }

    wanted = [seed.users[k] for k in ["U1", "U2", "U3", "U8", "U4"]]
    response = replace(client, m3, wanted)
    assert response.status_code == 200
    assert members(db, m3) == set(wanted)
    assert client.get(f"/api/v1/meetings/{m3}").json() == FORBIDDEN


def test_admin_list_is_for_admins_only(as_: As) -> None:
    assert as_("U1").get("/api/v1/admin/meetings").json() == FORBIDDEN


def test_new_participant_must_be_active_but_an_inactive_one_may_stay(
    as_: As, db: Connection, seed: SeedBase
) -> None:
    # TC-05-07 (API-09), and 05 API-09: an inactive participant already in may be kept
    db.execute(text("UPDATE users SET is_active = false WHERE id = :u"), {"u": seed.users["U7"]})
    m1, m3 = seed.meetings["M1"], seed.meetings["M3"]
    client = as_("U1")

    added = replace(client, m3, [seed.users[k] for k in ["U1", "U2", "U3", "U8", "U7"]])
    assert added.json() == validation("inactive_user")

    everyone_but_u2 = [seed.users[k] for k in ["U1", "U3", "U4", "U5", "U6", "U7", "U8"]]
    assert replace(client, m1, everyone_but_u2).status_code == 200
    assert members(db, m1) == set(everyone_but_u2)


def test_same_participants_change_nothing(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-05-08
    m1 = seed.meetings["M1"]
    query = text("SELECT user_id, created_at FROM meeting_participants WHERE meeting_id = :m")
    before = set(db.execute(query, {"m": m1}).all())

    response = replace(as_("U1"), m1, list(seed.users.values()))

    assert response.status_code == 200
    assert len(response.json()["meeting"]["participants"]) == 8
    assert set(db.execute(query, {"m": m1}).all()) == before


def test_pm_cannot_manage_a_meeting_they_are_not_in(
    as_: As, db: Connection, seed: SeedBase
) -> None:
    # TC-05-09: U2 made PM and taken out of M3
    m3 = seed.meetings["M3"]
    db.execute(text("UPDATE users SET is_pm = true WHERE id = :u"), {"u": seed.users["U2"]})
    db.execute(
        text("DELETE FROM meeting_participants WHERE meeting_id = :m AND user_id = :u"),
        {"m": m3, "u": seed.users["U2"]},
    )

    assert replace(as_("U2"), m3, [seed.users["U2"]]).json() == FORBIDDEN
    assert replace(as_("U2"), uuid.uuid4(), [seed.users["U2"]]).json() == FORBIDDEN


def test_participant_with_open_todos_cannot_be_removed(
    as_: As, db: Connection, seed: SeedBase
) -> None:
    # TC-04-06 (R-04-3, R-04-4): a PM in the meeting, and an administrator outside it
    u, m3 = seed.users, seed.meetings["M3"]
    confirm(as_("U1"), m3, [todo(u["U2"], "社外秘の作業A"), todo(u["U2"], "社外秘の作業B")])
    without_u2 = [u[k] for k in ["U1", "U3", "U8"]]

    answers = [replace(as_(who), m3, without_u2) for who in ["U1", "U6"]]

    for answer in answers:
        assert answer.status_code == 409
        assert answer.json() == {
            "error": {
                "code": "E-PARTICIPANT-HAS-OPEN-TODOS",
                "message": "a removed participant has open ToDo items",
                "details": [{"userId": str(u["U2"]), "name": "佐藤 健太", "openTodoCount": 2}],
            }
        }
        assert "社外秘" not in answer.text
    assert members(db, m3) == {u[k] for k in ["U1", "U2", "U3", "U8"]}


def test_every_removed_participant_with_open_todos_is_listed(
    as_: As, db: Connection, seed: SeedBase
) -> None:
    # One line per person (03 E-PARTICIPANTS-ERROR), in name order; done ToDo items not counted
    u, m3 = seed.users, seed.meetings["M3"]
    confirm(as_("U1"), m3, [todo(u["U2"]), todo(u["U3"]), todo(u["U3"]), todo(u["U8"])])
    db.execute(text("UPDATE items SET progress = 'done' WHERE assignee_id = :u"), {"u": u["U8"]})

    response = replace(as_("U1"), m3, [u["U1"]])

    assert response.json()["error"]["details"] == [
        {"userId": str(u["U3"]), "name": "佐藤 めぐみ", "openTodoCount": 2},
        {"userId": str(u["U2"]), "name": "佐藤 健太", "openTodoCount": 1},
    ]


def test_removed_participant_loses_the_meeting(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-04-08 (AC-04-6): both ToDo items move to U3 with API-25, then U2 can be removed
    u, m3 = seed.users, seed.meetings["M3"]
    client = as_("U1")
    confirm(client, m3, [todo(u["U2"], "A"), todo(u["U2"], "B")])
    for item_id in db.execute(text("SELECT id FROM items")).scalars():
        body = {"assigneeId": str(u["U3"])}
        assert client.patch(f"/api/v1/items/{item_id}", json=body, headers=FETCH).status_code == 200

    assert replace(client, m3, [u[k] for k in ["U1", "U3", "U8"]]).status_code == 200

    assert members(db, m3) == {u[k] for k in ["U1", "U3", "U8"]}
    assert as_("U2").get(f"/api/v1/meetings/{m3}").json() == FORBIDDEN


def test_participant_with_only_done_todos_can_be_removed(
    as_: As, db: Connection, seed: SeedBase
) -> None:
    # TC-04-09 (AC-04-7): the done ToDo keeps its assignee
    u, m3 = seed.users, seed.meetings["M3"]
    confirm(as_("U1"), m3, [todo(u["U2"], "済んだ作業")])
    db.execute(text("UPDATE items SET progress = 'done'"))

    assert replace(as_("U1"), m3, [u[k] for k in ["U1", "U3", "U8"]]).status_code == 200

    assignee = db.execute(text("SELECT assignee_id FROM items WHERE content = '済んだ作業'"))
    assert assignee.scalar_one() == u["U2"]


def test_my_meetings_count_open_overdue_and_unresolved(
    as_: As, db: Connection, seed: SeedBase, clock: Clock
) -> None:
    # API-06 step 3 (S-04.E-02): today is 2026-10-19 in Asia/Tokyo (07 §0.3)
    u, m3 = seed.users, seed.meetings["M3"]
    client = as_("U1")
    confirm(
        client,
        m3,
        [
            todo(u["U2"], "期限切れ", dueOn="2026-10-18"),
            todo(u["U2"], "今日が期限", dueOn="2026-10-19"),
            todo(u["U3"], "期限なし"),
            todo(u["U3"], "完了", dueOn="2026-10-01"),
            candidate("open", "未解決"),
            candidate("open", "解決済み"),
            candidate("decision", "決定"),
        ],
    )
    db.execute(text("UPDATE items SET progress = 'done' WHERE content = '完了'"))
    db.execute(text("UPDATE items SET resolved = true WHERE content = '解決済み'"))
    # 2026-10-19T14:59Z is still the 19th in Tokyo; 15:00Z is the 20th
    clock.now = clock.now.replace(hour=14, minute=59)

    counts = {m["name"]: m for m in client.get("/api/v1/meetings").json()["meetings"]}

    assert counts["通知告知打ち合わせ"] | {"id": None} == {
        "id": None,
        "name": "通知告知打ち合わせ",
        "endedAt": None,
        "participantCount": 4,
        "openTodoCount": 3,
        "overdueTodoCount": 1,
        "unresolvedOpenCount": 1,
    }
    assert counts["プロダクト定例"]["openTodoCount"] == 0

    clock.now = clock.now.replace(hour=15, minute=0)
    meetings = client.get("/api/v1/meetings").json()["meetings"]
    assert {m["name"]: m["overdueTodoCount"] for m in meetings}["通知告知打ち合わせ"] == 2


def test_first_login_user_cannot_use_meetings(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-03-03 on the real operations (API-05, API-06, API-07)
    client = as_("U2")
    db.execute(
        text("UPDATE users SET must_change_password = true WHERE id = :u"), {"u": seed.users["U2"]}
    )

    for url in ["/api/v1/users", "/api/v1/meetings", f"/api/v1/meetings/{seed.meetings['M1']}"]:
        assert client.get(url).json()["error"]["code"] == "E-PASSWORD-CHANGE-REQUIRED"


def test_ended_at_and_ended_by_come_together(db: Connection, seed: SeedBase) -> None:
    # TC-U-06
    for values in ["now(), NULL", f"NULL, '{seed.users['U1']}'"]:
        with pytest.raises(IntegrityError), db.begin_nested():
            db.execute(
                text(f"INSERT INTO meetings (name, ended_at, ended_by) VALUES ('x', {values})")
            )
    db.execute(
        text("INSERT INTO meetings (name, ended_at, ended_by) VALUES ('x', now(), :u)"),
        {"u": seed.users["U1"]},
    )


# --- API-10 会議体の終了 (task 35, F-24) ---


def end(client: TestClient, meeting_id: Any) -> httpx2.Response:
    return client.post(f"/api/v1/meetings/{meeting_id}/end", headers=FETCH)


def ended(db: Connection, meeting_id: uuid.UUID) -> tuple[Any, Any]:
    query = text("SELECT ended_at, ended_by FROM meetings WHERE id = :m")
    return tuple(db.execute(query, {"m": meeting_id}).one())


def test_an_ended_meeting_gets_no_new_session(
    as_: As, db: Connection, seed: SeedBase, clock: Clock
) -> None:
    # TC-24-01 (AC-24-1, R-24-2): U1 is a PM in M3
    m3 = seed.meetings["M3"]

    response = end(as_("U1"), m3)

    assert response.status_code == 200
    meeting = response.json()["meeting"]
    assert meeting["id"] == str(m3)
    assert meeting["endedAt"] == "2026-10-19T01:00:00Z"
    assert {p["id"] for p in meeting["participants"]} == {
        str(seed.users[k]) for k in ["U1", "U2", "U3", "U8"]
    }
    assert ended(db, m3) == (clock(), seed.users["U1"])
    drafted = create_draft(as_("U1"), m3)
    assert drafted.status_code == 409
    assert drafted.json()["error"]["code"] == "E-MEETING-ENDED"
    assert confirm(as_("U1"), m3).json()["error"]["code"] == "E-MEETING-ENDED"


def test_an_ended_meeting_is_still_read_and_its_todos_updated(
    as_: As, db: Connection, seed: SeedBase
) -> None:
    # TC-24-02 (AC-24-2, R-24-2, R-24-3): M3's ToDo X for U2 stays readable and changeable, and in
    # U2's own list
    m3 = seed.meetings["M3"]
    confirm(as_("U1"), m3, [todo(seed.users["U2"], "X")])
    x = db.execute(text("SELECT id FROM items WHERE content = 'X'")).scalar_one()
    end(as_("U1"), m3)
    u2 = as_("U2")

    changed = u2.patch(f"/api/v1/items/{x}", json={"progress": "doing"}, headers=FETCH)

    assert changed.status_code == 200
    assert u2.get(f"/api/v1/meetings/{m3}").json()["meeting"]["endedAt"] is not None
    assert [t["id"] for t in u2.get(f"/api/v1/meetings/{m3}/items").json()["todos"]] == [str(x)]
    assert str(x) in [t["id"] for t in u2.get("/api/v1/me/todos").json()["todos"]]
    cards = {m["name"]: m["endedAt"] for m in u2.get("/api/v1/meetings").json()["meetings"]}
    assert cards["通知告知打ち合わせ"] is not None
    assert cards["プロダクト定例"] is None


def test_only_pm_and_administrators_end_a_meeting(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-24-03 (AC-24-3, R-24-1): U2 has no role; a PM not in the meeting is refused like an
    # unknown ID (TC-05-09's rule); nothing is ended
    m1, m3 = seed.meetings["M1"], seed.meetings["M3"]
    db.execute(text("UPDATE users SET is_pm = true WHERE id = :u"), {"u": seed.users["U4"]})

    assert end(as_("U2"), m1).json() == FORBIDDEN
    assert end(as_("U4"), m3).json() == FORBIDDEN
    assert end(as_("U1"), uuid.uuid4()).json() == FORBIDDEN
    assert end(as_("U1"), "not-a-uuid").json() == FORBIDDEN
    assert ended(db, m1) == (None, None)
    assert ended(db, m3) == (None, None)


def test_an_administrator_ends_a_meeting_they_are_not_in(
    as_: As, db: Connection, seed: SeedBase
) -> None:
    # R-24-1 like API-09 (R-05-4): U6, an administrator, is not in M3
    m3 = seed.meetings["M3"]

    response = end(as_("U6"), m3)

    assert response.status_code == 200
    assert ended(db, m3)[1] == seed.users["U6"]


def test_ending_an_ended_meeting_changes_nothing(
    as_: As, db: Connection, seed: SeedBase, clock: Clock
) -> None:
    # TC-24-04 (05 §0.8, Q27): ended_at and ended_by stay those of the first end
    m3 = seed.meetings["M3"]
    end(as_("U1"), m3)
    first = ended(db, m3)
    clock.advance(hours=1)

    again = [end(as_(who), m3) for who in ["U1", "U6"]]

    for response in again:
        assert response.status_code == 200
        assert response.json()["meeting"]["endedAt"] == "2026-10-19T01:00:00Z"
    assert ended(db, m3) == first


CSRF = {"error": {"code": "E-CSRF", "message": "missing X-Requested-With header", "details": []}}


def test_create_and_replace_need_the_csrf_header(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-C-03 (05 §0.4), the API-08 and API-09 part (API-25 is in test_items.py): U1 is a PM in
    # M3, so only the missing header stops these
    client, m3, u = as_("U1"), seed.meetings["M3"], seed.users
    before = members(db, m3)

    created = client.post(
        "/api/v1/meetings", json={"name": "定例", "participantIds": [str(u["U1"])]}
    )
    replaced = client.put(
        f"/api/v1/meetings/{m3}/participants", json={"participantIds": [str(u["U1"])]}
    )

    assert (created.status_code, created.json()) == (403, CSRF)
    assert (replaced.status_code, replaced.json()) == (403, CSRF)
    assert db.execute(text("SELECT count(*) FROM meetings")).scalar() == 3
    assert members(db, m3) == before


def test_end_needs_the_csrf_header(as_: As, db: Connection, seed: SeedBase) -> None:
    m3 = seed.meetings["M3"]

    response = as_("U1").post(f"/api/v1/meetings/{m3}/end")

    assert response.json()["error"]["code"] == "E-CSRF"
    assert ended(db, m3) == (None, None)
