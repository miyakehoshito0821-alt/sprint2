"""API-22, API-24 and API-25 against the database (07 TC-12-*, TC-13-*, TC-14-*, TC-15-*,
TC-16-* on BE; TC-11-01, TC-11-09, TC-11-12 and TC-04-01/02/04/05, TC-05-06 on these
operations). Items are confirmed through API-20; today is 2026-10-19 in Asia/Tokyo (07 §0.3).
"""

import datetime
import uuid
from typing import Any

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, text

from tests.api_client import FETCH, As, Clock, candidate, confirm, todo
from tests.seed import SeedBase

FORBIDDEN = {"error": {"code": "E-FORBIDDEN", "message": "forbidden", "details": []}}


def item_id(db: Connection, content: str) -> str:
    query = text("SELECT id FROM items WHERE content = :c")
    return str(db.execute(query, {"c": content}).scalar_one())


def patch(client: TestClient, item: str, **body: Any) -> httpx2.Response:
    return client.patch(f"/api/v1/items/{item}", json=body, headers=FETCH)


def meeting_items(client: TestClient, meeting_id: Any) -> dict[str, Any]:
    response = client.get(f"/api/v1/meetings/{meeting_id}/items")
    assert response.status_code == 200
    body: dict[str, Any] = response.json()
    return body


def my_todos(client: TestClient) -> list[dict[str, Any]]:
    response = client.get("/api/v1/me/todos")
    assert response.status_code == 200
    todos: list[dict[str, Any]] = response.json()["todos"]
    return todos


def contents(rows: list[dict[str, Any]]) -> list[str]:
    return [r["content"] for r in rows]


def rules(response: httpx2.Response) -> list[tuple[str, str]]:
    assert response.status_code == 400
    return [(d["field"], d["rule"]) for d in response.json()["error"]["details"]]


# API-25 (TC-12-*, TC-16-*)


def test_progress_changes_and_anyone_in_the_meeting_may_change_it(
    as_: As, db: Connection, seed: SeedBase, clock: Clock
) -> None:
    # TC-12-01 (R-12-1), TC-12-02 (R-12-2): X is U2's; U5 changes it
    confirm(as_("U1"), seed.meetings["M1"], [todo(seed.users["U2"], "X")])
    x = item_id(db, "X")
    client = as_("U5")
    clock.advance(minutes=5)

    doing = patch(client, x, progress="doing")
    done = patch(client, x, progress="done")

    assert (doing.status_code, done.status_code) == (200, 200)
    item = done.json()["item"]
    assert item["progress"] == "done"
    assert item["updatedBy"]["id"] == str(seed.users["U5"])
    assert item["updatedAt"] == "2026-10-19T01:05:00Z"


def test_assignee_cannot_be_emptied(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-12-03 (R-12-3)
    confirm(as_("U1"), seed.meetings["M1"], [todo(seed.users["U2"], "X")])

    assert rules(patch(as_("U1"), item_id(db, "X"), assigneeId=None)) == [
        ("assigneeId", "required")
    ]


def test_due_date_is_set_changed_and_emptied(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-12-04 (AC-12-4)
    client = as_("U1")
    confirm(client, seed.meetings["M1"], [todo(seed.users["U2"], "X")])
    x = item_id(db, "X")

    answers = [patch(client, x, dueOn=d) for d in ["2026-10-30", "2026-11-06", None]]

    assert [a.json()["item"]["dueOn"] for a in answers] == ["2026-10-30", "2026-11-06", None]
    assert db.execute(text("SELECT due_on FROM items")).scalar_one() is None


def test_inactive_assignee_is_replaced(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-12-05 (AC-12-5, R-00-4), BE part: the inactive assignee is shown, then replaced
    client = as_("U1")
    confirm(client, seed.meetings["M1"], [todo(seed.users["U7"], "X")])
    db.execute(text("UPDATE users SET is_active = false WHERE id = :u"), {"u": seed.users["U7"]})

    shown = meeting_items(client, seed.meetings["M1"])["todos"][0]["assignee"]
    response = patch(client, item_id(db, "X"), assigneeId=str(seed.users["U3"]))

    assert shown == {"id": str(seed.users["U7"]), "name": "中村 美咲", "isActive": False}
    assert response.json()["item"]["assignee"]["id"] == str(seed.users["U3"])


def test_assignee_must_be_an_active_participant(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-12-06: U7 inactive, U4 not in M3
    client = as_("U1")
    confirm(client, seed.meetings["M3"], [todo(seed.users["U2"], "X")])
    db.execute(text("UPDATE users SET is_active = false WHERE id = :u"), {"u": seed.users["U7"]})
    db.execute(
        text("INSERT INTO meeting_participants (meeting_id, user_id) VALUES (:m, :u)"),
        {"m": seed.meetings["M3"], "u": seed.users["U7"]},
    )
    x = item_id(db, "X")

    assert rules(patch(client, x, assigneeId=str(seed.users["U7"]))) == [
        ("assigneeId", "inactive_user")
    ]
    assert rules(patch(client, x, assigneeId=str(seed.users["U4"]))) == [
        ("assigneeId", "not_participant")
    ]


def test_same_value_changes_nothing(as_: As, db: Connection, seed: SeedBase, clock: Clock) -> None:
    # TC-12-07 (05 §0.8, Q27)
    confirm(as_("U1"), seed.meetings["M1"], [todo(seed.users["U2"], "X")])
    x = item_id(db, "X")
    client = as_("U1")
    patch(client, x, progress="done")
    before = db.execute(text("SELECT updated_by, updated_at FROM items")).one()
    clock.advance(minutes=10)

    response = as_("U5").patch(f"/api/v1/items/{x}", json={"progress": "done"}, headers=FETCH)

    assert response.status_code == 200
    assert db.execute(text("SELECT updated_by, updated_at FROM items")).one() == before


@pytest.mark.parametrize(
    ("target", "body", "expected"),
    [
        ("X", {"resolved": True}, [("resolved", "not_applicable")]),  # TC-12-08 (a)
        ("Y", {"progress": "done"}, [("progress", "not_applicable")]),  # TC-12-08 (b)
        ("X", {}, [("", "empty_update")]),  # TC-12-08 (c)
        ("D", {"content": " 　"}, [("content", "required")]),  # TC-20-03 (R-20-4)
        ("D", {"content": None}, [("content", "required")]),
        ("D", {"content": "あ" * 2001}, [("content", "max_length")]),
        ("X", {"progress": "finished"}, [("progress", "format")]),
    ],
)
def test_update_validation(
    as_: As,
    db: Connection,
    seed: SeedBase,
    target: str,
    body: dict[str, Any],
    expected: list[tuple[str, str]],
) -> None:
    client = as_("U1")
    confirm(
        client,
        seed.meetings["M1"],
        [todo(seed.users["U2"], "X"), candidate("open", "Y"), candidate("decision", "D")],
    )
    before = db.execute(text("SELECT * FROM items ORDER BY id")).all()

    assert rules(patch(client, item_id(db, target), **body)) == expected
    assert db.execute(text("SELECT * FROM items ORDER BY id")).all() == before


def test_content_is_edited_by_any_participant(
    as_: As, db: Connection, seed: SeedBase, clock: Clock
) -> None:
    # TC-20-01 (AC-20-1, R-20-1, R-20-2): U3 has no role; trimmed, code points counted
    confirm(as_("U1"), seed.meetings["M1"], [candidate("decision", "D")])
    clock.now = datetime.datetime(2026, 10, 21, 1, 0, tzinfo=datetime.UTC)

    response = patch(as_("U3"), item_id(db, "D"), content="  直した決定😀  ")

    assert response.status_code == 200
    item = response.json()["item"]
    assert item["content"] == "直した決定😀"
    assert item["updatedBy"] == {
        "id": str(seed.users["U3"]),
        "name": "佐藤 めぐみ",
        "isActive": True,
    }
    assert item["updatedAt"] == "2026-10-21T01:00:00Z"
    assert patch(as_("U3"), item["id"], content="あ" * 2000).status_code == 200


def test_content_of_a_confirmed_item_is_accepted(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-11-09, updated for Scope 2: Scope 1 answered content with not_editable (AC-11-8: only
    # read in Scope 1); with F-20 a participant edits it after the confirmation
    confirm(as_("U1"), seed.meetings["M1"], [candidate("decision", "D")])

    response = patch(as_("U1"), item_id(db, "D"), content="確定後に直した内容")

    assert response.status_code == 200
    assert response.json()["item"]["content"] == "確定後に直した内容"
    query = text("SELECT content FROM items")
    assert db.execute(query).scalar_one() == "確定後に直した内容"


@pytest.mark.parametrize("kind", ["todo", "open"])
def test_content_of_a_todo_or_open_item_is_edited(
    as_: As, db: Connection, seed: SeedBase, kind: str
) -> None:
    # 05 API-25: content is for every kind (S-14.E-02, S-09.E-12)
    made = todo(seed.users["U2"], "前") if kind == "todo" else candidate("open", "前")
    confirm(as_("U1"), seed.meetings["M1"], [made])

    response = patch(as_("U2"), item_id(db, "前"), content="後")

    assert response.json()["item"]["content"] == "後"


def test_progress_change_records_the_last_update(
    as_: As, db: Connection, seed: SeedBase, clock: Clock
) -> None:
    # TC-20-02 (AC-20-2, R-20-2)
    confirm(as_("U1"), seed.meetings["M1"], [todo(seed.users["U2"], "X")])
    clock.advance(hours=1)

    patch(as_("U5"), item_id(db, "X"), progress="doing")

    row = db.execute(text("SELECT updated_by, updated_at FROM items")).one()
    assert tuple(row) == (seed.users["U5"], clock.now)


def test_same_content_changes_nothing(
    as_: As, db: Connection, seed: SeedBase, clock: Clock
) -> None:
    # 05 §0.8 (Q27): sending the content it already has, once trimmed, changes nothing
    confirm(as_("U1"), seed.meetings["M1"], [candidate("decision", "D")])
    before = db.execute(text("SELECT updated_by, updated_at FROM items")).one()
    clock.advance(minutes=10)

    assert patch(as_("U3"), item_id(db, "D"), content=" D ").status_code == 200

    assert db.execute(text("SELECT updated_by, updated_at FROM items")).one() == before


def test_open_item_resolved_and_back(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-16-01 (R-16-2: U7 has no role), TC-16-02 (R-16-1: no decision is made), TC-16-03 (Q9)
    confirm(as_("U1"), seed.meetings["M1"], [candidate("open", "Y")])
    y = item_id(db, "Y")
    client = as_("U7")

    resolved = patch(client, y, resolved=True)
    decisions = db.execute(text("SELECT count(*) FROM items WHERE kind = 'decision'")).scalar_one()
    reopened = patch(client, y, resolved=False)

    assert resolved.json()["item"]["resolved"] is True
    assert decisions == 0
    assert reopened.json()["item"]["resolved"] is False


def test_done_and_back_keeps_the_carry_over(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-26-03 (R-26-4) and TC-26-07 (R-26-6) through API-25
    client, m1 = as_("U1"), seed.meetings["M1"]
    confirm(client, m1, [todo(seed.users["U2"], "X")], held_on="2026-10-06")
    confirm(client, m1, held_on="2026-10-13")
    x = item_id(db, "X")
    patch(client, x, progress="done")
    confirm(client, m1, held_on="2026-10-20")
    patch(client, x, progress="doing")
    confirm(client, m1, held_on="2026-10-27")

    count = db.execute(text("SELECT carryover_count FROM items")).scalar_one()
    assert count == 2


def test_ended_meeting_items_can_still_change(as_: As, db: Connection, seed: SeedBase) -> None:
    # R-12-4
    confirm(as_("U1"), seed.meetings["M3"], [todo(seed.users["U2"], "X")])
    db.execute(
        text("UPDATE meetings SET ended_at = now(), ended_by = :u WHERE id = :m"),
        {"u": seed.users["U1"], "m": seed.meetings["M3"]},
    )

    assert patch(as_("U2"), item_id(db, "X"), progress="done").status_code == 200


# API-24 (TC-13-*)


def test_my_todos_across_meetings(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-13-01 (R-13-1), TC-13-02, TC-13-05 (R-24-3), TC-11-01 (API-24 part), TC-04-04 (API-24)
    u = seed.users
    client = as_("U1")
    confirm(
        client,
        seed.meetings["M1"],
        [
            todo(u["U2"], "M1 の1"),
            todo(u["U2"], "M1 の2"),
            todo(u["U2"], "済み"),
            todo(u["U3"], "めぐみさんの"),
        ],
    )
    confirm(client, seed.meetings["M3"], [todo(u["U2"], "M3 の")])
    patch(client, item_id(db, "済み"), progress="done")
    db.execute(
        text("UPDATE meetings SET ended_at = now(), ended_by = :u WHERE id = :m"),
        {"u": u["U1"], "m": seed.meetings["M3"]},
    )

    todos = my_todos(as_("U2"))

    assert sorted(contents(todos)) == ["M1 の1", "M1 の2", "M3 の"]
    assert {t["content"]: t["meetingName"] for t in todos}["M3 の"] == "通知告知打ち合わせ"
    assert todos[0]["progress"] == "todo"
    # U4 is not in M3: none of M3's items, even one assigned to U4 directly in the database
    db.execute(text("UPDATE items SET assignee_id = :u WHERE content = 'M3 の'"), {"u": u["U4"]})
    assert "M3 の" not in contents(my_todos(as_("U4")))


def test_my_todos_order(as_: As, seed: SeedBase) -> None:
    # TC-13-03 (R-13-2, Q25)
    client, u2 = as_("U1"), seed.users["U2"]
    confirm(
        client,
        seed.meetings["M1"],
        [todo(u2, "10-25（10-06 の回）", dueOn="2026-10-25")],
        held_on="2026-10-06",
    )
    confirm(
        client,
        seed.meetings["M1"],
        [
            todo(u2, "10-25（10-13 の回）", dueOn="2026-10-25"),
            todo(u2, "期限なし"),
            todo(u2, "10-21", dueOn="2026-10-21"),
        ],
        held_on="2026-10-13",
    )

    assert contents(my_todos(as_("U2"))) == [
        "10-21",
        "10-25（10-06 の回）",
        "10-25（10-13 の回）",
        "期限なし",
    ]


def test_overdue_is_judged_by_the_server(as_: As, seed: SeedBase, clock: Clock) -> None:
    # TC-13-04 (R-13-3): today is 2026-10-19 in Tokyo
    client, u2 = as_("U1"), seed.users["U2"]
    confirm(
        client,
        seed.meetings["M1"],
        [todo(u2, "昨日まで", dueOn="2026-10-18"), todo(u2, "今日まで", dueOn="2026-10-19")],
    )

    response = as_("U2").get("/api/v1/me/todos").json()

    assert {t["content"]: t["isOverdue"] for t in response["todos"]} == {
        "昨日まで": True,
        "今日まで": False,
    }
    assert response["today"] == "2026-10-19"
    clock.now = clock.now.replace(hour=15)  # 2026-10-20 00:00 in Tokyo
    assert {t["content"]: t["isOverdue"] for t in my_todos(as_("U2"))}["今日まで"] is True


# API-22 (TC-14-*, TC-15-*)


def test_meeting_items(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-14-01, TC-14-02 (U4 has no role), TC-14-04 (done included), TC-15-01, TC-15-06,
    # TC-04-01 (API-22 for an absent participant); decisions are not returned
    u, m1 = seed.users, seed.meetings["M1"]
    client = as_("U1")
    a = confirm(
        client,
        m1,
        [
            todo(u["U2"], "X", dueOn="2026-10-30"),
            candidate("decision", "決定"),
            candidate("open", "Y"),
        ],
        held_on="2026-10-06",
        participantIds=[str(u["U1"])],
    )
    b = confirm(
        client, m1, [todo(u["U3"], "Y の ToDo"), todo(u["U5"], "済み")], held_on="2026-10-13"
    )
    patch(client, item_id(db, "済み"), progress="done")

    body = meeting_items(as_("U4"), m1)

    assert contents(body["todos"]) == ["X", "Y の ToDo", "済み"]
    assert contents(body["opens"]) == ["Y"]
    assert body["latestConfirmedSession"] == {"id": b.json()["sessionId"], "heldOn": "2026-10-13"}
    assert body["today"] == "2026-10-19"
    x = body["todos"][0]
    assert (x["originHeldOn"], x["sessionId"], x["dueOn"], x["progress"]) == (
        "2026-10-06",
        a.json()["sessionId"],
        "2026-10-30",
        "todo",
    )
    assert x["assignee"]["id"] == str(u["U2"])
    # F-26 (Scope 2): X is from 10-06 and still open when 10-13 was confirmed (R-26-2)
    assert x["carryoverCount"] == 1


def test_carried_todo_is_one_item(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-15-03 (R-15-3), TC-11-12 (latestConfirmedSession after an empty confirmation)
    client, m1 = as_("U1"), seed.meetings["M1"]
    confirm(client, m1, [todo(seed.users["U2"], "X")], held_on="2026-10-06")
    confirm(client, m1, held_on="2026-10-13")
    c = confirm(client, m1, held_on="2026-10-20").json()["sessionId"]

    body = meeting_items(client, m1)

    assert contents(body["todos"]) == ["X"]
    assert body["latestConfirmedSession"]["id"] == c
    assert db.execute(text("SELECT count(*) FROM items")).scalar_one() == 1


def test_every_open_todo_of_past_sessions_is_listed(as_: As, seed: SeedBase) -> None:
    # TC-15-04 (AC-15-4, KPI): twenty open ToDo items over past sessions, all listed
    client, m1, u2 = as_("U1"), seed.meetings["M1"], seed.users["U2"]
    for week in range(4):
        confirm(
            client,
            m1,
            [todo(u2, f"週{week}-{n}") for n in range(5)],
            held_on=f"2026-09-{7 + 7 * week:02d}",
        )

    assert len(meeting_items(client, m1)["todos"]) == 20


def test_other_meetings_items_are_not_included(as_: As, seed: SeedBase) -> None:
    # TC-15-05 (AC-15-5)
    client = as_("U1")
    confirm(
        client,
        seed.meetings["M3"],
        [todo(seed.users["U2"], "M3 の ToDo"), candidate("open", "M3 の未決")],
    )

    body = meeting_items(client, seed.meetings["M1"])

    assert (body["todos"], body["opens"]) == ([], [])


def test_same_due_date_by_origin_session(
    as_: As, db: Connection, seed: SeedBase, clock: Clock
) -> None:
    # TC-15-07, updated for Scope 2 (R-15-7 Scope 2, G-3a, 05 API-22 step 3, R-15-2): within a due
    # date, the most carried over first, then the origin session, oldest first. P's ToDo was open
    # when Q (the same day, created after) was confirmed, so it is carried over once (R-26-2);
    # the 10-06 session, confirmed last but held earlier, carries nothing over (R-26-5).
    client, m1, u2 = as_("U1"), seed.meetings["M1"], seed.users["U2"]
    confirm(client, m1, [todo(u2, "P の", dueOn="2026-10-25")], held_on="2026-10-13")
    clock.advance(minutes=1)
    confirm(client, m1, [todo(u2, "Q の", dueOn="2026-10-25")], held_on="2026-10-13")
    confirm(client, m1, [todo(u2, "10-06 の", dueOn="2026-10-25")], held_on="2026-10-06")

    todos = meeting_items(client, m1)["todos"]

    assert [(t["content"], t["carryoverCount"]) for t in todos] == [
        ("P の", 1),
        ("10-06 の", 0),
        ("Q の", 0),
    ]


def test_no_sessions_yet(as_: As, seed: SeedBase) -> None:
    # TC-15-08 (R-15-8)
    body = meeting_items(as_("U1"), seed.meetings["M1"])
    assert (body["latestConfirmedSession"], body["todos"], body["opens"]) == (None, [], [])


def test_open_items_by_origin_then_position(as_: As, seed: SeedBase) -> None:
    client, m1 = as_("U1"), seed.meetings["M1"]
    confirm(
        client, m1, [candidate("open", "13-a"), candidate("open", "13-b")], held_on="2026-10-13"
    )
    confirm(client, m1, [candidate("open", "06")], held_on="2026-10-06")

    assert contents(meeting_items(client, m1)["opens"]) == ["06", "13-a", "13-b"]


# Who may (05 §0.3)


@pytest.mark.parametrize("who", ["U4", "U6"])
def test_non_participant_gets_403(as_: As, db: Connection, seed: SeedBase, who: str) -> None:
    # TC-04-02 (U4) and TC-04-05 / TC-05-06 (U6) on API-22 and API-25; missing or malformed IDs
    # get the same answer. R-20-1: the content too is edited only by the meeting's participants
    confirm(as_("U1"), seed.meetings["M3"], [todo(seed.users["U2"], "X")])
    x = item_id(db, "X")
    client = as_(who)

    answers = [
        client.get(f"/api/v1/meetings/{seed.meetings['M3']}/items"),
        patch(client, x, progress="done"),
        patch(client, x, content="参加者でない人が直した内容"),
        patch(client, str(uuid.uuid4()), progress="done"),
        patch(client, "not-a-uuid", progress="done"),
        client.get(f"/api/v1/meetings/{uuid.uuid4()}/items"),
    ]

    assert [a.json() for a in answers] == [FORBIDDEN] * 6
    row = db.execute(text("SELECT progress, content FROM items")).one()
    assert tuple(row) == ("todo", "X")


@pytest.mark.parametrize("body", [{"progress": "done"}, {"content": "CSRF なしで直した内容"}])
def test_update_needs_the_csrf_header(
    as_: As, db: Connection, seed: SeedBase, body: dict[str, Any]
) -> None:
    # TC-C-03 (05 §0.4), the API-25 part (API-08 and API-09 are in test_meetings.py)
    confirm(as_("U1"), seed.meetings["M1"], [todo(seed.users["U2"], "X")])
    response = as_("U1").patch(f"/api/v1/items/{item_id(db, 'X')}", json=body)
    assert response.json()["error"]["code"] == "E-CSRF"
    row = db.execute(text("SELECT progress, content FROM items")).one()
    assert tuple(row) == ("todo", "X")
