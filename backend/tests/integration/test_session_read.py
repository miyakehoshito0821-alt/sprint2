"""API-12, API-13, API-21, API-23 against the database (07 TC-04-01・02・05 on these operations,
TC-06-09, TC-10-04, TC-11-02 and TC-11-08 on the reads). Sessions are confirmed through API-20;
drafts and their reads are in test_drafts.py.
"""

import datetime
import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, text

from tests.api_client import As, Clock, candidate, confirm, todo
from tests.seed import SeedBase

FORBIDDEN = {"error": {"code": "E-FORBIDDEN", "message": "forbidden", "details": []}}


def ref(seed: SeedBase, key: str, name: str) -> dict[str, Any]:
    return {"id": str(seed.users[key]), "name": name, "isActive": True}


def reads(client: TestClient, meeting_id: Any, session_id: Any) -> list[Any]:
    """API-12 on the meeting; API-13, API-21 and API-23 on the session."""
    return [
        client.get(f"/api/v1/meetings/{meeting_id}/sessions"),
        client.get(f"/api/v1/sessions/{session_id}"),
        client.get(f"/api/v1/sessions/{session_id}/excluded-candidates"),
        client.get(f"/api/v1/sessions/{session_id}/items"),
    ]


def test_absent_participant_reads_the_session(as_: As, seed: SeedBase) -> None:
    # TC-04-01 (AC-04-1), TC-11-08 (AC-11-8): U4 is in M1 but not among session A's participants
    u = seed.users
    a = confirm(
        as_("U1"),
        seed.meetings["M1"],
        [candidate("decision", "決定"), todo(u["U2"], "作業"), candidate("open", "未決")],
        participantIds=[str(u["U1"]), str(u["U2"])],
    ).json()["sessionId"]

    answers = reads(as_("U4"), seed.meetings["M1"], a)

    assert [r.status_code for r in answers] == [200] * 4
    assert [i["kind"] for i in answers[3].json()["items"]] == ["decision", "todo", "open"]


@pytest.mark.parametrize("who", ["U4", "U6"])
def test_non_participant_gets_the_same_403(as_: As, seed: SeedBase, who: str) -> None:
    # TC-04-02 (U4), TC-04-05 (U6, a system administrator outside M3): a missing or malformed ID
    # gets the same answer (05 §0.3)
    b = confirm(as_("U1"), seed.meetings["M3"], [todo(seed.users["U2"], "X")]).json()["sessionId"]
    client = as_(who)

    answers = [
        *reads(client, seed.meetings["M3"], b),
        *reads(client, uuid.uuid4(), uuid.uuid4()),
        *reads(client, "not-a-uuid", "not-a-uuid"),
    ]

    assert [r.status_code for r in answers] == [403] * 12
    assert all(r.json() == FORBIDDEN for r in answers)


def test_sessions_newest_first(as_: As, seed: SeedBase, clock: Clock) -> None:
    # TC-06-09, the API-12 part; held_on, then created_at, newest first (03 S-05.E-31)
    client, m1 = as_("U1"), seed.meetings["M1"]
    first = confirm(client, m1, held_on="2026-10-13").json()["sessionId"]
    clock.advance(minutes=1)
    same_day_later = confirm(client, m1, held_on="2026-10-13").json()["sessionId"]
    newest = confirm(client, m1, held_on="2026-10-20").json()["sessionId"]
    confirm(client, seed.meetings["M2"], held_on="2026-10-27")

    sessions = client.get(f"/api/v1/meetings/{m1}/sessions").json()["sessions"]

    assert [s["id"] for s in sessions] == [newest, same_day_later, first]
    assert sessions[2] == {
        "id": first,
        "heldOn": "2026-10-13",
        "status": "confirmed",
        "confirmedBy": ref(seed, "U1", "田中 大輔"),
        "confirmedAt": "2026-10-19T01:00:00Z",
        "createdBy": ref(seed, "U1", "田中 大輔"),
    }


def test_session_detail(as_: As, seed: SeedBase, clock: Clock) -> None:
    # TC-11-02, the API-13 part (R-11-2). A confirmed session has no saved candidates (04 T-09)
    clock.now = datetime.datetime(2026, 10, 20, 5, 0, tzinfo=datetime.UTC)
    u = seed.users
    client = as_("U8")
    a = confirm(
        client,
        seed.meetings["M1"],
        participantIds=[str(u[k]) for k in ["U1", "U2", "U8"]],
    ).json()["sessionId"]

    session = client.get(f"/api/v1/sessions/{a}").json()["session"]

    assert session == {
        "id": a,
        "meetingId": str(seed.meetings["M1"]),
        "heldOn": "2026-10-20",
        "status": "confirmed",
        # by name in Japanese order (高橋 before 佐藤 before 田中)
        "participants": [
            ref(seed, "U8", "高橋 彩"),
            ref(seed, "U2", "佐藤 健太"),
            ref(seed, "U1", "田中 大輔"),
        ],
        "confirmedBy": ref(seed, "U8", "高橋 彩"),
        "confirmedAt": "2026-10-20T05:00:00Z",
        "rawText": "田中: 今日の議題は…",
        "candidates": [],
    }


def test_excluded_candidates(as_: As, seed: SeedBase) -> None:
    # TC-10-04, the API-21 part (R-10-4): in the order they were excluded
    a = confirm(
        as_("U8"),
        seed.meetings["M1"],
        [
            candidate("todo", "後で外した", excludedAt="2026-10-19T00:58:00Z"),
            candidate("decision", "残す"),
            candidate("open", "", excludedAt="2026-10-19T00:50:00Z"),
        ],
    ).json()["sessionId"]

    excluded = as_("U1").get(f"/api/v1/sessions/{a}/excluded-candidates").json()["excluded"]

    assert [(e["kind"], e["content"], e["excludedAt"]) for e in excluded] == [
        ("open", "", "2026-10-19T00:50:00Z"),
        ("todo", "後で外した", "2026-10-19T00:58:00Z"),
    ]
    assert {e["excludedBy"]["id"] for e in excluded} == {str(seed.users["U8"])}
    assert set(excluded[0]) == {"id", "kind", "content", "excludedBy", "excludedAt"}


def test_session_items(as_: As, db: Connection, seed: SeedBase, clock: Clock) -> None:
    # API-23: the Item shape of 05 §3 by position; overdue against today in Asia/Tokyo; an
    # inactive assignee is still shown (R-00-4)
    u = seed.users
    client = as_("U1")
    a = confirm(
        client,
        seed.meetings["M1"],
        [
            candidate("decision", "決定"),
            todo(u["U2"], "期限切れ", dueOn="2026-10-18"),
            todo(u["U7"], "今日まで", dueOn="2026-10-19"),
            todo(u["U2"], "済み", dueOn="2026-10-01"),
            candidate("open", "未決"),
        ],
        held_on="2026-10-13",
    ).json()["sessionId"]
    db.execute(text("UPDATE items SET progress = 'done' WHERE content = '済み'"))
    db.execute(text("UPDATE users SET is_active = false WHERE id = :u"), {"u": u["U7"]})

    items = client.get(f"/api/v1/sessions/{a}/items").json()["items"]

    assert [(i["content"], i["position"], i["isOverdue"]) for i in items] == [
        ("決定", 0, False),
        ("期限切れ", 1, True),
        ("今日まで", 2, False),
        ("済み", 3, False),
        ("未決", 4, False),
    ]
    assert items[2]["assignee"] == {"id": str(u["U7"]), "name": "中村 美咲", "isActive": False}
    assert items[1] == {
        "id": items[1]["id"],
        "meetingId": str(seed.meetings["M1"]),
        "sessionId": a,
        "originHeldOn": "2026-10-13",
        "kind": "todo",
        "content": "期限切れ",
        "assignee": ref(seed, "U2", "佐藤 健太"),
        "dueOn": "2026-10-18",
        "progress": "todo",
        "resolved": None,
        "isOverdue": True,
        "carryoverCount": 0,
        "position": 1,
        "updatedBy": ref(seed, "U1", "田中 大輔"),
        "updatedAt": "2026-10-19T01:00:00Z",
    }
    assert items[4]["resolved"] is False and items[4]["progress"] is None


def test_carried_todo_shows_only_in_its_first_session(as_: As, seed: SeedBase) -> None:
    # API-23 step 2 (R-15-3)
    client, m1 = as_("U1"), seed.meetings["M1"]
    a = confirm(client, m1, [todo(seed.users["U2"], "X")], held_on="2026-10-13").json()
    b = confirm(client, m1, [candidate()], held_on="2026-10-20").json()

    in_a = client.get(f"/api/v1/sessions/{a['sessionId']}/items").json()["items"]
    in_b = client.get(f"/api/v1/sessions/{b['sessionId']}/items").json()["items"]

    assert [i["content"] for i in in_a] == ["X"]
    assert [i["content"] for i in in_b] == ["内容"]


def test_raw_text_reads_as_pasted(as_: As, seed: SeedBase) -> None:
    # TC-22-01 (AC-22-1): line breaks, full-width spaces, emoji and edge spaces stay as sent.
    # TC-22-02 (AC-22-2) is test_non_participant_gets_the_same_403: the 403 body has no 原文.
    raw_text = "  田中: 今日は😀\r\n\n　佐藤: 全角空白のあと\t タブ  \n"
    a = confirm(as_("U1"), seed.meetings["M1"], rawText=raw_text).json()["sessionId"]

    session = as_("U4").get(f"/api/v1/sessions/{a}").json()["session"]

    assert session["rawText"].encode() == raw_text.encode()
