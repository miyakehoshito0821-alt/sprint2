"""F-19 下書き (Scope 2) against the database: API-14, API-18, API-19, API-33, and the reads of a
draft through API-12 and API-13 (07 TC-19-*, TC-26-06, and the API-14 / API-18 / API-19 / API-33
parts of TC-04-02, TC-06-02, TC-06-03, TC-06-05, TC-06-10, TC-11-06, TC-11-13, TC-24-01).
"""

import datetime
import threading
import uuid
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from sqlalchemy import Connection, text
from sqlalchemy.orm import Session

from app.api.errors import ApiError
from app.db import get_engine
from app.models import Meeting, MeetingSession, User
from app.schemas.sessions import CandidateIn, CreateSession
from app.services import drafts
from tests.api_client import (
    FETCH,
    NOW,
    As,
    Clock,
    candidate,
    confirm,
    confirm_draft,
    create_draft,
    save_candidates,
    todo,
)
from tests.integration.test_confirm import TABLES_BY_DEPENDENCY
from tests.seed import SeedBase, insert_seed_base

FORBIDDEN = {"error": {"code": "E-FORBIDDEN", "message": "forbidden", "details": []}}


def count(db: Connection, table: str) -> int:
    n: int = db.execute(text(f"SELECT count(*) FROM {table}")).scalar_one()
    return n


def ref(seed: SeedBase, key: str, name: str) -> dict[str, Any]:
    return {"id": str(seed.users[key]), "name": name, "isActive": True}


def validation(response: Any) -> list[dict[str, Any]]:
    assert response.status_code == 400
    error: dict[str, Any] = response.json()["error"]
    assert error["code"] == "E-VALIDATION"
    return list(error["details"])


def end_meeting(db: Connection, seed: SeedBase, key: str) -> None:
    db.execute(
        text("UPDATE meetings SET ended_at = now(), ended_by = :u WHERE id = :m"),
        {"u": seed.users["U1"], "m": seed.meetings[key]},
    )


# --- API-14 開催回の作成（下書き） ---


@pytest.mark.parametrize("by", ["U8", "U1"])
def test_create_draft(as_: As, db: Connection, seed: SeedBase, clock: Clock, by: str) -> None:
    # F-19 正常フロー 1, R-06-5: U8 has no role; U1 (PM) is TC-06-11 (AC-06-1, API-14)
    u = seed.users
    raw_text = "田中: 今日の議題は3点です。\n\n  佐藤: 了解です。  \n"
    response = create_draft(
        as_(by),
        seed.meetings["M1"],
        participantIds=[str(u["U1"]), str(u["U8"])],
        rawText=raw_text,
    )

    assert response.status_code == 201
    session_id = response.json()["sessionId"]
    assert response.json() == {"sessionId": session_id}
    row = db.execute(
        text(
            "SELECT meeting_id, held_on, status, raw_text, created_by, updated_by, created_at,"
            " confirmed_by FROM sessions WHERE id = :s"
        ),
        {"s": session_id},
    ).one()
    assert tuple(row) == (
        seed.meetings["M1"],
        datetime.date(2026, 10, 20),
        "draft",
        raw_text,
        u[by],
        u[by],
        clock.now,
        None,
    )
    participants = db.execute(
        text("SELECT user_id FROM session_participants WHERE session_id = :s"), {"s": session_id}
    )
    assert set(participants.scalars()) == {u["U1"], u["U8"]}
    assert count(db, "items") == 0


@pytest.mark.parametrize("held_on", [None, ""])
def test_draft_held_on_is_required(as_: As, db: Connection, seed: SeedBase, held_on: Any) -> None:
    # TC-06-02, the API-14 part
    response = create_draft(as_("U1"), seed.meetings["M1"], heldOn=held_on)

    assert validation(response) == [{"field": "heldOn", "rule": "required"}]
    assert count(db, "sessions") == 0


def test_draft_raw_text_rules(as_: As, seed: SeedBase) -> None:
    # TC-06-03 (N-02) and 05 API-14 step 4, on API-14: code points, blank is `required`
    client, m1 = as_("U1"), seed.meetings["M1"]

    too_long = create_draft(client, m1, rawText="😀" * 50001)
    assert validation(too_long) == [{"field": "rawText", "rule": "max_length"}]
    assert validation(create_draft(client, m1, rawText=" \n　")) == [
        {"field": "rawText", "rule": "required"}
    ]
    assert create_draft(client, m1, rawText="😀" * 50000).status_code == 201


def test_draft_participants_come_from_the_meeting(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-06-05, the API-14 part (R-06-2): U4 is not in M3
    u = seed.users
    client, m3 = as_("U1"), seed.meetings["M3"]

    outsider = create_draft(client, m3, participantIds=[str(u["U1"]), str(u["U4"])])
    repeated = create_draft(client, m3, participantIds=[str(u["U1"]), str(u["U1"])])

    assert validation(outsider) == [{"field": "participantIds", "rule": "not_participant"}]
    assert validation(repeated) == [{"field": "participantIds", "rule": "duplicate"}]
    assert count(db, "sessions") == 0


def test_same_draft_id_twice(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-06-10, the API-14 part (05 §0.8): the second request creates nothing
    client, session_id = as_("U1"), str(uuid.uuid4())
    assert create_draft(client, seed.meetings["M1"], sessionId=session_id).status_code == 201

    again = create_draft(client, seed.meetings["M1"], sessionId=session_id, heldOn="2026-10-27")

    assert again.status_code == 409
    assert again.json()["error"] == {
        "code": "E-ALREADY-CREATED",
        "message": "the session already exists",
        "details": [{"field": "sessionId", "rule": "exists"}],
    }
    assert count(db, "sessions") == 1


def test_ended_meeting_gets_no_draft(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-24-01, the API-14 part (R-06-6, R-24-2); the meeting is ended directly until API-10
    end_meeting(db, seed, "M3")

    response = create_draft(as_("U1"), seed.meetings["M3"])

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "E-MEETING-ENDED"
    assert count(db, "sessions") == 0


@pytest.mark.parametrize("meeting", ["M3", "missing", "not-a-uuid"])
def test_draft_outside_the_meeting_is_403(
    as_: As, db: Connection, seed: SeedBase, meeting: str
) -> None:
    # TC-04-02, the API-14 part: the same 403 for a meeting U4 is not in, or one that is not there
    meeting_id = seed.meetings.get(meeting, uuid.uuid4() if meeting == "missing" else meeting)

    response = create_draft(as_("U4"), meeting_id)

    assert response.status_code == 403
    assert response.json() == FORBIDDEN
    assert count(db, "sessions") == 0


def test_draft_needs_the_csrf_header(as_: As, db: Connection, seed: SeedBase) -> None:
    body = {"sessionId": str(uuid.uuid4()), "heldOn": "2026-10-20", "participantIds": []}
    url = f"/api/v1/meetings/{seed.meetings['M1']}/sessions"

    response = as_("U1").post(url, json=body | {"rawText": "原文"})

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "E-CSRF"


# --- API-12 / API-13 on a draft ---


def test_drafts_are_listed_with_their_creator(as_: As, seed: SeedBase, clock: Clock) -> None:
    # API-12 (Scope 2): drafts and confirmed sessions together, newest first, with createdBy
    m1 = seed.meetings["M1"]
    confirmed = confirm(as_("U1"), m1, held_on="2026-10-13").json()["sessionId"]
    clock.advance(minutes=1)
    draft = create_draft(as_("U8"), m1, held_on="2026-10-20").json()["sessionId"]

    sessions = as_("U2").get(f"/api/v1/meetings/{m1}/sessions").json()["sessions"]

    assert sessions == [
        {
            "id": draft,
            "heldOn": "2026-10-20",
            "status": "draft",
            "confirmedBy": None,
            "confirmedAt": None,
            "createdBy": ref(seed, "U8", "高橋 彩"),
        },
        {
            "id": confirmed,
            "heldOn": "2026-10-13",
            "status": "confirmed",
            "confirmedBy": ref(seed, "U1", "田中 大輔"),
            "confirmedAt": "2026-10-19T01:00:00Z",
            "createdBy": ref(seed, "U1", "田中 大輔"),
        },
    ]


def test_draft_detail(as_: As, seed: SeedBase) -> None:
    # API-13 (Scope 2): another participant reads the draft and its 原文 as pasted (R-19-1)
    u = seed.users
    raw_text = "改行\n全角空白　と絵文字😀\n"
    draft = create_draft(
        as_("U8"), seed.meetings["M1"], participantIds=[str(u["U8"])], rawText=raw_text
    ).json()["sessionId"]

    session = as_("U2").get(f"/api/v1/sessions/{draft}").json()["session"]

    assert session == {
        "id": draft,
        "meetingId": str(seed.meetings["M1"]),
        "heldOn": "2026-10-20",
        "status": "draft",
        "participants": [ref(seed, "U8", "高橋 彩")],
        "confirmedBy": None,
        "confirmedAt": None,
        "rawText": raw_text,
        "candidates": [],
    }


# --- API-19 下書きの削除 ---


def delete(client: Any, session_id: Any) -> Any:
    return client.delete(f"/api/v1/sessions/{session_id}", headers=FETCH)


def test_delete_draft(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-19-03 (AC-19-3): gone from API-12, with its participants (04 Q24); R-19-1: anyone in the
    # meeting may delete it
    m1, u = seed.meetings["M1"], seed.users
    draft = create_draft(as_("U8"), m1, participantIds=[str(u["U8"])]).json()["sessionId"]
    client = as_("U2")

    response = delete(client, draft)

    assert response.status_code == 204
    assert response.content == b""
    assert client.get(f"/api/v1/meetings/{m1}/sessions").json()["sessions"] == []
    assert count(db, "sessions") == count(db, "session_participants") == 0


def test_confirmed_session_cannot_be_deleted(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-11-06 (AC-11-6, R-11-7) and TC-19-04, the API-19 part (R-19-2): the rows stay
    client = as_("U1")
    session_id = confirm(client, seed.meetings["M1"], [todo(seed.users["U2"])]).json()["sessionId"]

    response = delete(client, session_id)

    assert response.status_code == 409
    assert response.json()["error"] == {
        "code": "E-SESSION-CONFIRMED",
        "message": "the session is confirmed",
        "details": [],
    }
    assert count(db, "sessions") == count(db, "items") == 1


@pytest.mark.parametrize("target", ["outsider", "missing", "not-a-uuid", "deleted"])
def test_delete_outside_or_missing_is_403(
    as_: As, db: Connection, seed: SeedBase, target: str
) -> None:
    # TC-04-02, the API-19 part: U4 is not in M3; a deleted draft is E-FORBIDDEN (05 API-19)
    draft = create_draft(as_("U1"), seed.meetings["M3"]).json()["sessionId"]
    if target == "deleted":
        assert delete(as_("U1"), draft).status_code == 204
    session_id = {"outsider": draft, "missing": uuid.uuid4(), "not-a-uuid": "x"}.get(target, draft)
    client = as_("U4" if target == "outsider" else "U1")

    response = delete(client, session_id)

    assert response.status_code == 403
    assert response.json() == FORBIDDEN
    assert count(db, "sessions") == (0 if target == "deleted" else 1)


def test_delete_needs_the_csrf_header(as_: As, db: Connection, seed: SeedBase) -> None:
    client = as_("U1")
    draft = create_draft(client, seed.meetings["M1"]).json()["sessionId"]

    response = client.delete(f"/api/v1/sessions/{draft}")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "E-CSRF"
    assert count(db, "sessions") == 1


# --- API-18 候補の保存（下書き） ---


def draft_in(as_: As, seed: SeedBase, who: str = "U8", meeting: str = "M1") -> str:
    session_id: str = create_draft(as_(who), seed.meetings[meeting]).json()["sessionId"]
    return session_id


def at(clock: Clock, minutes: int = 0) -> str:
    moment = clock.now + datetime.timedelta(minutes=minutes)
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def test_save_and_reopen_the_draft(as_: As, db: Connection, seed: SeedBase, clock: Clock) -> None:
    # TC-19-01 (AC-19-1): three candidates, one excluded; API-13 gives back what was sent, in order
    u, draft = seed.users, draft_in(as_, seed)
    clock.advance(minutes=5)
    sent = [
        todo(
            u["U2"],
            "リリースノート",
            dueOn="2026-10-30",
            aiAssigneeUnconfirmed=True,
            aiDueUnconfirmed=True,
            source="ai",
        ),
        candidate("open", "", source="manual"),  # a draft may keep a blank content (04 T-09)
        candidate("decision", "不要", excludedAt=at(clock)),
    ]

    response = save_candidates(as_("U8"), draft, sent)

    assert response.status_code == 200
    saved_at = at(clock)
    expected = [c | {"excludedBy": None} for c in sent[:2]] + [
        sent[2] | {"excludedBy": ref(seed, "U8", "高橋 彩")}
    ]
    assert response.json() == {"candidates": expected, "savedAt": saved_at}
    reopened = as_("U8").get(f"/api/v1/sessions/{draft}").json()["session"]
    assert reopened["candidates"] == expected
    row = db.execute(
        text("SELECT updated_by, updated_at FROM sessions WHERE id = :s"), {"s": draft}
    )
    assert tuple(row.one()) == (u["U8"], clock.now)


def test_save_replaces_the_candidates(as_: As, db: Connection, seed: SeedBase) -> None:
    # 05 API-18 step 5: the whole list, in the order sent; an empty list leaves none
    draft, client = draft_in(as_, seed), as_("U8")
    first, second = candidate(content="一"), candidate(content="二")
    save_candidates(client, draft, [first, second])

    swapped = save_candidates(client, draft, [second, first]).json()["candidates"]
    assert [c["content"] for c in swapped] == ["二", "一"]
    rows = db.execute(text("SELECT content, position FROM candidates ORDER BY position")).all()
    assert [tuple(r) for r in rows] == [("二", 0), ("一", 1)]

    assert save_candidates(client, draft, []).json()["candidates"] == []
    assert count(db, "candidates") == 0


def test_an_exclusion_keeps_who_and_when(as_: As, seed: SeedBase, clock: Clock) -> None:
    # 04 T-09 外した印 (05 API-18 step 4, Q4): U8 excludes; U2 saves later and keeps U8's mark;
    # taking the exclusion back clears it
    draft = draft_in(as_, seed)
    excluded = candidate(content="外す", excludedAt=at(clock))
    save_candidates(as_("U8"), draft, [excluded])
    clock.advance(minutes=30)

    again = save_candidates(as_("U2"), draft, [excluded | {"excludedAt": at(clock)}]).json()
    assert again["candidates"][0]["excludedBy"] == ref(seed, "U8", "高橋 彩")
    assert again["candidates"][0]["excludedAt"] == at(clock, -30)

    back = save_candidates(as_("U2"), draft, [excluded | {"excludedAt": None}]).json()
    assert back["candidates"][0] == excluded | {"excludedAt": None, "excludedBy": None}


def test_draft_candidate_rules(as_: As, db: Connection, seed: SeedBase, clock: Clock) -> None:
    # TC-11-13, the API-18 part, and 05 API-18 step 3: every candidate's errors at once
    u, draft = seed.users, draft_in(as_, seed, meeting="M3")
    db.execute(text("UPDATE users SET is_active = false WHERE id = :u"), {"u": u["U3"]})
    sent = [
        candidate("decision", assigneeId=u["U2"], dueOn="2026-10-30"),
        candidate("open", aiAssigneeUnconfirmed=True, aiDueUnconfirmed=True),
        todo(u["U4"]),  # not in M3
        todo(u["U3"]),  # inactive
        candidate("todo", aiAssigneeUnconfirmed=True, aiDueUnconfirmed=True),
        candidate(excludedAt=at(clock, 10)),
    ]

    response = save_candidates(as_("U1"), draft, sent)

    def error(n: int, field: str, rule: str) -> dict[str, Any]:
        return {"field": f"candidates[{n}].{field}", "rule": rule, "index": n}

    assert validation(response) == [
        error(0, "assigneeId", "not_applicable"),
        error(0, "dueOn", "not_applicable"),
        error(1, "aiAssigneeUnconfirmed", "not_applicable"),
        error(1, "aiDueUnconfirmed", "not_applicable"),
        error(2, "assigneeId", "not_participant"),
        error(3, "assigneeId", "inactive_user"),
        error(4, "aiAssigneeUnconfirmed", "not_applicable"),
        error(4, "aiDueUnconfirmed", "not_applicable"),
        error(5, "excludedAt", "range"),
    ]
    assert count(db, "candidates") == 0


def test_draft_candidate_shape(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-11-13, the API-18 part: (b) 301 candidates (c) a repeated id (and a too long content)
    client, draft = as_("U8"), draft_in(as_, seed)
    one = candidate()

    many = save_candidates(client, draft, [candidate() for _ in range(301)])
    repeated = save_candidates(client, draft, [one, one])
    too_long = save_candidates(client, draft, [candidate(content="あ" * 2001)])

    assert validation(many) == [{"field": "candidates", "rule": "max_items"}]
    assert validation(repeated) == [{"field": "candidates", "rule": "duplicate"}]
    assert validation(too_long) == [
        {"field": "candidates[0].content", "rule": "max_length", "index": 0}
    ]
    assert save_candidates(client, draft, [candidate() for _ in range(300)]).status_code == 200


def test_confirmed_session_takes_no_candidates(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-19-04, the API-18 part (R-11-7)
    client = as_("U1")
    session_id = confirm(client, seed.meetings["M1"]).json()["sessionId"]

    response = save_candidates(client, session_id, [candidate()])

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "E-SESSION-CONFIRMED"
    assert count(db, "candidates") == 0


def test_save_outside_the_meeting_is_403(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-04-02, the API-18 part: U4 is not in M3
    draft = draft_in(as_, seed, who="U1", meeting="M3")

    answers = [
        save_candidates(as_("U4"), draft, [candidate()]),
        save_candidates(as_("U4"), uuid.uuid4(), [candidate()]),
    ]

    assert [r.status_code for r in answers] == [403, 403]
    assert all(r.json() == FORBIDDEN for r in answers)
    assert count(db, "candidates") == 0


def test_draft_todo_is_not_tracked(as_: As, seed: SeedBase) -> None:
    # TC-19-05 (AC-19-4, R-19-3): a draft's ToDo is in neither API-22 nor API-24
    m1, u2 = seed.meetings["M1"], seed.users["U2"]
    save_candidates(as_("U8"), draft_in(as_, seed), [todo(u2, "下書きの ToDo")])

    client = as_("U2")
    meeting_items = client.get(f"/api/v1/meetings/{m1}/items").json()
    assert meeting_items["todos"] == meeting_items["opens"] == []
    assert client.get("/api/v1/me/todos").json()["todos"] == []


def test_a_draft_does_not_carry_over(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-19-06 / TC-26-06 (AC-26-6, R-26-5): saving a later draft leaves X's count alone
    m1, u2 = seed.meetings["M1"], seed.users["U2"]
    confirm(as_("U1"), m1, [todo(u2, "X")], held_on="2026-10-13")
    draft = create_draft(as_("U8"), m1, held_on="2026-10-20").json()["sessionId"]

    save_candidates(as_("U8"), draft, [todo(u2, "Y")])

    query = text("SELECT carryover_count FROM items WHERE content = 'X'")
    assert db.execute(query).scalar_one() == 0


# --- API-33 下書きの確定 ---


def test_another_participant_confirms_the_draft(
    as_: As, db: Connection, seed: SeedBase, clock: Clock
) -> None:
    # TC-19-02 (AC-19-2, R-19-1): U8 saves, U2 confirms the same candidates; U8's exclusion stays
    # U8's, the candidates move to T-10 / T-11 and leave T-09 (04 T-09)
    u, m1 = seed.users, seed.meetings["M1"]
    draft = draft_in(as_, seed)
    sent = [
        todo(u["U2"], "リリースノート", dueOn="2026-10-30"),
        candidate("open", "未決"),
        candidate("decision", "不要", excludedAt=at(clock)),
    ]
    save_candidates(as_("U8"), draft, sent)
    clock.advance(hours=1)

    response = confirm_draft(as_("U2"), draft, sent)

    assert response.status_code == 200
    assert response.json() == {"sessionId": draft}
    row = db.execute(
        text("SELECT status, confirmed_by, confirmed_at, updated_by FROM sessions WHERE id = :s"),
        {"s": draft},
    ).one()
    assert tuple(row) == ("confirmed", u["U2"], clock.now, u["U2"])
    items = db.execute(
        text("SELECT kind, content, position, updated_by FROM items ORDER BY position")
    ).all()
    assert [tuple(i) for i in items] == [
        ("todo", "リリースノート", 0, u["U2"]),
        ("open", "未決", 1, u["U2"]),
    ]
    excluded = db.execute(text("SELECT content, excluded_by FROM excluded_candidates")).one()
    assert tuple(excluded) == ("不要", u["U8"])
    assert count(db, "candidates") == 0
    sessions = as_("U1").get(f"/api/v1/meetings/{m1}/sessions").json()["sessions"]
    assert sessions[0]["status"] == "confirmed"
    assert sessions[0]["confirmedBy"] == ref(seed, "U2", "佐藤 健太")


def test_exclusion_made_at_confirmation_is_the_confirmers(
    as_: As, db: Connection, seed: SeedBase, clock: Clock
) -> None:
    # 05 API-33 step 5: a candidate first excluded when confirming is recorded as the confirmer's
    draft = draft_in(as_, seed)
    one = candidate(content="外す")
    save_candidates(as_("U8"), draft, [one])

    confirm_draft(as_("U2"), draft, [one | {"excludedAt": at(clock)}])

    excluded = db.execute(text("SELECT excluded_by FROM excluded_candidates")).scalar_one()
    assert excluded == seed.users["U2"]
    assert count(db, "items") == 0  # R-11-9: everything excluded still confirms


def test_confirm_draft_carries_over(as_: As, db: Connection, seed: SeedBase) -> None:
    # API-33 step 7 (R-26-2): an earlier open ToDo X gains one; the new ToDo starts at 0
    m1, u2 = seed.meetings["M1"], seed.users["U2"]
    confirm(as_("U1"), m1, [todo(u2, "X")], held_on="2026-10-13")
    draft = create_draft(as_("U8"), m1, held_on="2026-10-20").json()["sessionId"]

    assert confirm_draft(as_("U8"), draft, [todo(u2, "Y")]).status_code == 200

    rows = db.execute(text("SELECT content, carryover_count FROM items ORDER BY content")).all()
    assert [tuple(r) for r in rows] == [("X", 1), ("Y", 0)]


def test_confirmed_session_is_not_confirmed_again(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-19-04, the API-33 part (R-11-7): a second confirmation, and one on an API-20 session
    client, m1, u2 = as_("U1"), seed.meetings["M1"], seed.users["U2"]
    draft = create_draft(client, m1).json()["sessionId"]
    assert confirm_draft(client, draft, [todo(u2, "X")]).status_code == 200
    by_api_20 = confirm(client, m1, [todo(u2, "Y")]).json()["sessionId"]

    answers = [confirm_draft(client, s, [todo(u2, "Z")]) for s in (draft, by_api_20)]

    assert [r.status_code for r in answers] == [409, 409]
    assert all(r.json()["error"]["code"] == "E-SESSION-CONFIRMED" for r in answers)
    assert count(db, "items") == 2


def test_ended_meeting_confirms_no_draft(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-24-01, the API-33 part (R-06-6): a draft left in a meeting that has since ended
    draft = draft_in(as_, seed, who="U1", meeting="M3")
    end_meeting(db, seed, "M3")

    response = confirm_draft(as_("U1"), draft, [candidate()])

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "E-MEETING-ENDED"
    assert db.execute(text("SELECT status FROM sessions")).scalar_one() == "draft"


def test_confirm_draft_candidate_rules(
    as_: As, db: Connection, seed: SeedBase, clock: Clock
) -> None:
    # TC-11-13, the API-33 part, and API-20 step 5's rules (05 API-33 step 4)
    u, draft = seed.users, draft_in(as_, seed, who="U1", meeting="M3")
    sent = [
        candidate(content=" "),
        candidate("todo"),
        todo(u["U2"], aiAssigneeUnconfirmed=True),
        todo(u["U4"]),  # not in M3
        candidate("decision", assigneeId=u["U2"]),
    ]

    response = confirm_draft(as_("U1"), draft, sent)

    def error(n: int, field: str, rule: str) -> dict[str, Any]:
        return {"field": f"candidates[{n}].{field}", "rule": rule, "index": n}

    assert validation(response) == [
        error(0, "content", "required"),
        error(1, "assigneeId", "required"),
        error(2, "aiAssigneeUnconfirmed", "ai_estimate_unconfirmed"),
        error(3, "assigneeId", "not_participant"),
        error(4, "assigneeId", "not_applicable"),
    ]
    one = candidate()
    assert validation(confirm_draft(as_("U1"), draft, [one, one])) == [
        {"field": "candidates", "rule": "duplicate"}
    ]
    assert validation(confirm_draft(as_("U1"), draft, [candidate() for _ in range(301)])) == [
        {"field": "candidates", "rule": "max_items"}
    ]
    assert db.execute(text("SELECT status FROM sessions")).scalar_one() == "draft"
    assert count(db, "items") == 0


def test_confirm_draft_outside_the_meeting_is_403(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-04-02, the API-33 part: U4 is not in M3
    draft = draft_in(as_, seed, who="U1", meeting="M3")

    answers = [
        confirm_draft(as_("U4"), draft, []),
        confirm_draft(as_("U4"), uuid.uuid4(), []),
        confirm_draft(as_("U4"), "not-a-uuid", []),
    ]

    assert [r.status_code for r in answers] == [403] * 3
    assert all(r.json() == FORBIDDEN for r in answers)
    assert db.execute(text("SELECT status FROM sessions")).scalar_one() == "draft"


# Two confirmations of one draft at once (05 API-33 steps 2–3) need committed data and separate
# connections, outside the per-test transaction.


@pytest.fixture
def committed() -> Iterator[SeedBase]:
    with get_engine().begin() as connection:
        seed = insert_seed_base(connection)
    yield seed
    with get_engine().begin() as connection:
        for table in TABLES_BY_DEPENDENCY:
            connection.execute(text(f"DELETE FROM {table}"))


def run_confirm_draft(seed: SeedBase, draft_id: uuid.UUID, content: str) -> str:
    candidates = [CandidateIn.model_validate(todo(seed.users["U2"], content))]
    with Session(get_engine()) as session:
        user = session.get_one(User, seed.users["U1"])
        draft = session.get_one(MeetingSession, draft_id)
        try:
            drafts.confirm_draft(session, user, draft, candidates, NOW)
        except ApiError as error:
            return error.code
        return "confirmed"


def test_a_draft_is_confirmed_once(committed: SeedBase) -> None:
    # Two people press 確定する at once: one confirms, the other gets E-SESSION-CONFIRMED and
    # writes nothing
    body = CreateSession.model_validate(
        {
            "sessionId": str(uuid.uuid4()),
            "heldOn": "2026-10-20",
            "participantIds": [],
            "rawText": "原文",
        }
    )
    with Session(get_engine()) as session:
        user = session.get_one(User, committed.users["U1"])
        meeting = session.get_one(Meeting, committed.meetings["M1"])
        draft_id = drafts.create_draft(session, user, meeting, body, NOW)
    start = threading.Barrier(2)

    def confirm_at_once(content: str) -> str:
        start.wait()
        return run_confirm_draft(committed, draft_id, content)

    with ThreadPoolExecutor(2) as pool:
        outcomes = list(pool.map(confirm_at_once, ["A", "B"]))

    assert sorted(outcomes) == ["E-SESSION-CONFIRMED", "confirmed"]
    with get_engine().connect() as connection:
        assert connection.execute(text("SELECT count(*) FROM items")).scalar_one() == 1
