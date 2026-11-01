"""API-20 開催回を作って確定 against the database (07 TC-06-*, TC-09-*, TC-10-*, TC-11-*, TC-26-*
rows on API-20; TC-U-13). The database is read directly here; the reads through API-12, 13, 21
and 23 are in test_session_read.py, those through API-22, 24 and 25 in test_items.py.
"""

import datetime
import pathlib
import threading
import time
import uuid
from collections.abc import Iterator, Sequence
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from sqlalchemy import Connection, text
from sqlalchemy.orm import Session

from app.db import get_engine
from app.models import User
from app.schemas.sessions import ConfirmSession
from app.services.confirm import confirm_session
from tests.api_client import NOW, As, Clock, candidate, confirm, todo
from tests.seed import SeedBase, insert_seed_base

SAMPLES = pathlib.Path(__file__).parents[3] / "docs" / "samples"
FORBIDDEN = {"error": {"code": "E-FORBIDDEN", "message": "forbidden", "details": []}}


def count(db: Connection, table: str) -> int:
    n: int = db.execute(text(f"SELECT count(*) FROM {table}")).scalar_one()
    return n


def validation(response: Any) -> list[dict[str, Any]]:
    assert response.status_code == 400
    error: dict[str, Any] = response.json()["error"]
    assert error["code"] == "E-VALIDATION"
    return list(error["details"])


def items(db: Connection, session_id: str) -> Sequence[Any]:
    return db.execute(
        text(
            "SELECT kind, content, assignee_id, due_on, progress, resolved, carryover_count,"
            " position, updated_by, updated_at FROM items WHERE session_id = :s ORDER BY position"
        ),
        {"s": session_id},
    ).all()


def carryover(db: Connection, content: str) -> int:
    query = text("SELECT carryover_count FROM items WHERE content = :c")
    n: int = db.execute(query, {"c": content}).scalar_one()
    return n


def test_confirm_creates_the_session(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-06-01, R-06-5 / R-11-1 (U8 has no role)
    raw_text = "田中: 今日の議題は3点です。\n\n  佐藤: 了解です。  \n"
    response = confirm(as_("U8"), seed.meetings["M1"], [candidate()], rawText=raw_text)

    assert response.status_code == 201
    session_id = response.json()["sessionId"]
    assert response.json() == {"sessionId": session_id}
    row = db.execute(
        text("SELECT meeting_id, held_on, raw_text FROM sessions WHERE id = :s"), {"s": session_id}
    ).one()
    assert tuple(row) == (seed.meetings["M1"], datetime.date(2026, 10, 20), raw_text)


@pytest.mark.parametrize("held_on", [None, ""])
def test_held_on_is_required(as_: As, db: Connection, seed: SeedBase, held_on: Any) -> None:
    # TC-06-02 (BE)
    # None leaves heldOn out of the body
    response = confirm(as_("U1"), seed.meetings["M1"], heldOn=held_on)

    assert validation(response) == [{"field": "heldOn", "rule": "required"}]
    assert count(db, "sessions") == 0


def test_raw_text_is_counted_in_code_points(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-06-03, N-02: 50,000 code points pass, 50,001 do not, emoji counted as one each
    client, m1 = as_("U1"), seed.meetings["M1"]

    too_long = confirm(client, m1, rawText="😀" * 50001)
    assert validation(too_long) == [{"field": "rawText", "rule": "max_length"}]

    assert confirm(client, m1, rawText="😀" * 50000).status_code == 201
    assert db.execute(text("SELECT char_length(raw_text) FROM sessions")).scalar_one() == 50000


@pytest.mark.parametrize("raw_text", ["", " \n　"])
def test_raw_text_must_not_be_blank(as_: As, seed: SeedBase, raw_text: str) -> None:
    response = confirm(as_("U1"), seed.meetings["M1"], rawText=raw_text)
    assert validation(response) == [{"field": "rawText", "rule": "required"}]


def test_session_participants_come_from_the_meeting(
    as_: As, db: Connection, seed: SeedBase
) -> None:
    # TC-06-05 (R-06-2): U4 is not in M3
    u = seed.users
    response = confirm(as_("U1"), seed.meetings["M3"], participantIds=[str(u["U1"]), str(u["U4"])])

    assert validation(response) == [{"field": "participantIds", "rule": "not_participant"}]
    assert count(db, "sessions") == 0


def test_session_participants_are_recorded(as_: As, db: Connection, seed: SeedBase) -> None:
    u = seed.users
    ids = [str(u["U1"]), str(u["U8"])]
    session_id = confirm(as_("U1"), seed.meetings["M3"], participantIds=ids).json()["sessionId"]

    rows = db.execute(
        text("SELECT user_id FROM session_participants WHERE session_id = :s"), {"s": session_id}
    )
    assert set(rows.scalars()) == {u["U1"], u["U8"]}


def test_participant_ids_shape(as_: As, seed: SeedBase) -> None:
    client, m1, u1 = as_("U1"), seed.meetings["M1"], str(seed.users["U1"])
    assert validation(confirm(client, m1, participantIds=[u1, u1])) == [
        {"field": "participantIds", "rule": "duplicate"}
    ]
    too_many = [str(uuid.uuid4()) for _ in range(51)]
    assert validation(confirm(client, m1, participantIds=too_many)) == [
        {"field": "participantIds", "rule": "max_items"}
    ]


def test_ended_meeting_gets_no_session(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-06-06, API-20 part (R-06-6)
    db.execute(
        text("UPDATE meetings SET ended_at = now(), ended_by = :u WHERE id = :m"),
        {"u": seed.users["U1"], "m": seed.meetings["M3"]},
    )

    response = confirm(as_("U1"), seed.meetings["M3"], [candidate()])

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "E-MEETING-ENDED"
    assert count(db, "sessions") == 0


@pytest.mark.parametrize(
    "sample", ["通知告知打ち合わせ_2026-09-25.txt", "通知告知打ち合わせ_2026-10-15.txt"]
)
def test_samples_are_stored_as_pasted(as_: As, db: Connection, seed: SeedBase, sample: str) -> None:
    # TC-06-07 (AC-06-7): no speaker names / bullet points
    raw_text = (SAMPLES / sample).read_text(encoding="utf-8")

    response = confirm(as_("U1"), seed.meetings["M3"], rawText=raw_text)

    assert response.status_code == 201
    assert db.execute(text("SELECT raw_text FROM sessions")).scalar_one() == raw_text


def test_each_kind_becomes_an_item(as_: As, db: Connection, seed: SeedBase, clock: Clock) -> None:
    # TC-06-09, TC-09-01 (T-04 disabled, no source kept), TC-11-01, TC-11-05; F-11
    u1, u2 = seed.users["U1"], seed.users["U2"]
    candidates = [
        candidate("decision", "  リリース日は11月1日　"),
        todo(u2, "リリースノートの下書き", dueOn="2026-10-30", source="ai"),
        todo(u2, "告知文の確認"),
        candidate("open", "通知の文面は未定"),
    ]

    response = confirm(as_("U1"), seed.meetings["M1"], candidates)

    session_id = response.json()["sessionId"]
    status = db.execute(text("SELECT status FROM sessions WHERE id = :s"), {"s": session_id})
    assert status.scalar_one() == "confirmed"
    assert items(db, session_id) == [
        ("decision", "リリース日は11月1日", None, None, None, None, 0, 0, u1, NOW),
        (
            "todo",
            "リリースノートの下書き",
            u2,
            datetime.date(2026, 10, 30),
            "todo",
            None,
            0,
            1,
            u1,
            NOW,
        ),
        ("todo", "告知文の確認", u2, None, "todo", None, 0, 2, u1, NOW),
        ("open", "通知の文面は未定", None, None, None, False, 0, 3, u1, NOW),
    ]
    meeting_of_items = db.execute(text("SELECT DISTINCT meeting_id FROM items")).scalars().all()
    assert meeting_of_items == [seed.meetings["M1"]]


def test_same_session_id_twice(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-06-10, R-26-3 (a resubmission does not carry over again), TC-U-09 (the confirmed
    # session is left as it was)
    client, m1, u2 = as_("U1"), seed.meetings["M1"], seed.users["U2"]
    confirm(client, m1, [todo(u2, "X")], held_on="2026-10-13")
    first = confirm(client, m1, [candidate()])
    session_id = first.json()["sessionId"]
    before = db.execute(text("SELECT * FROM sessions WHERE id = :s"), {"s": session_id}).one()

    again = confirm(client, m1, [candidate(), candidate()], sessionId=session_id, rawText="別")

    assert again.status_code == 409
    assert again.json()["error"] == {
        "code": "E-ALREADY-CREATED",
        "message": "the session already exists",
        "details": [{"field": "sessionId", "rule": "exists"}],
    }
    assert (count(db, "sessions"), count(db, "items")) == (2, 2)
    after = db.execute(text("SELECT * FROM sessions WHERE id = :s"), {"s": session_id}).one()
    assert after == before
    assert carryover(db, "X") == 1


def test_assignee_outside_the_meeting(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-09-04 (R-09-3): U4 is not in M3
    response = confirm(as_("U1"), seed.meetings["M3"], [todo(seed.users["U4"])])

    assert validation(response) == [
        {"field": "candidates[0].assigneeId", "rule": "not_participant", "index": 0}
    ]
    assert count(db, "sessions") == 0


def test_inactive_assignee(as_: As, db: Connection, seed: SeedBase) -> None:
    # R-10-7: an assignee must be an active participant
    db.execute(text("UPDATE users SET is_active = false WHERE id = :u"), {"u": seed.users["U7"]})

    response = confirm(as_("U1"), seed.meetings["M1"], [todo(seed.users["U7"])])

    assert validation(response) == [
        {"field": "candidates[0].assigneeId", "rule": "inactive_user", "index": 0}
    ]


def test_todo_without_assignee(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-10-02 (BE), TC-11-03 (R-11-5): every error carries the candidate's index
    candidates = [candidate("decision", "決定"), candidate("todo", "担当者不明の作業")]

    response = confirm(as_("U1"), seed.meetings["M1"], candidates)

    assert validation(response) == [
        {"field": "candidates[1].assigneeId", "rule": "required", "index": 1}
    ]
    assert count(db, "sessions") == 0


def test_excluded_candidate_is_recorded(
    as_: As, db: Connection, seed: SeedBase, clock: Clock
) -> None:
    # TC-10-04 (R-10-4) API-20 part; an excluded candidate is not checked like the others and
    # takes no position among the items
    excluded_at = "2026-10-19T00:55:00Z"
    candidates = [
        candidate("todo", "", excludedAt=excluded_at, aiAssigneeUnconfirmed=True),
        candidate("decision", "残す決定"),
    ]

    session_id = confirm(as_("U8"), seed.meetings["M1"], candidates).json()["sessionId"]

    rows = db.execute(
        text("SELECT kind, content, excluded_by, excluded_at, created_at FROM excluded_candidates")
    ).all()
    assert rows == [
        (
            "todo",
            "",
            seed.users["U8"],
            datetime.datetime(2026, 10, 19, 0, 55, tzinfo=datetime.UTC),
            NOW,
        )
    ]
    assert [(i.kind, i.content, i.position) for i in items(db, session_id)] == [
        ("decision", "残す決定", 0)
    ]


def test_absent_participant_may_be_assigned(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-10-05 (R-10-7): U4 is in M1 but not among the session's participants
    ids = [str(seed.users["U1"])]
    response = confirm(as_("U1"), seed.meetings["M1"], [todo(seed.users["U4"])], participantIds=ids)

    assert response.status_code == 201


def test_excluded_at_in_the_future(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-10-07: now + 10 minutes
    late = candidate(excludedAt="2026-10-19T01:10:00Z")

    response = confirm(as_("U1"), seed.meetings["M1"], [late])

    assert validation(response) == [
        {"field": "candidates[0].excludedAt", "rule": "range", "index": 0}
    ]


def test_confirmed_by_and_at(as_: As, db: Connection, seed: SeedBase, clock: Clock) -> None:
    # TC-11-02, API-20 part (R-11-2): the API-13 read is task 19
    clock.now = datetime.datetime(2026, 10, 20, 5, 0, tzinfo=datetime.UTC)
    client = as_("U8")

    session_id = confirm(client, seed.meetings["M1"]).json()["sessionId"]

    row = db.execute(
        text(
            "SELECT created_by, updated_by, confirmed_by, created_at, updated_at, confirmed_at"
            " FROM sessions WHERE id = :s"
        ),
        {"s": session_id},
    ).one()
    u8 = seed.users["U8"]
    assert tuple(row) == (u8, u8, u8, clock.now, clock.now, clock.now)


def test_unconfirmed_ai_estimate(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-11-04 (R-11-6)
    marked = todo(seed.users["U2"], dueOn="2026-10-30", aiDueUnconfirmed=True)

    response = confirm(as_("U1"), seed.meetings["M1"], [marked])

    assert validation(response) == [
        {"field": "candidates[0].aiDueUnconfirmed", "rule": "ai_estimate_unconfirmed", "index": 0}
    ]


def test_nothing_left_to_confirm(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-11-10 (R-11-9): every candidate excluded still confirms the session
    excluded = candidate(excludedAt="2026-10-19T00:59:00Z")

    response = confirm(as_("U1"), seed.meetings["M1"], [excluded])

    assert response.status_code == 201
    assert count(db, "items") == 0
    assert db.execute(text("SELECT status FROM sessions")).scalar_one() == "confirmed"


def test_empty_session_still_carries_over(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-11-12, API-20 part (AC-11-10): the API-22 read is task 22
    client, m1 = as_("U1"), seed.meetings["M1"]
    confirm(client, m1, [todo(seed.users["U2"], "X")], held_on="2026-10-13")

    assert confirm(client, m1, [], held_on="2026-10-20").status_code == 201

    assert carryover(db, "X") == 1


@pytest.mark.parametrize(
    ("candidates", "detail"),
    [
        ([candidate(content="　 ")], ("candidates[0].content", "required")),
        ([candidate() for _ in range(301)], ("candidates", "max_items")),
        ([candidate(id="0193a6b2-0000-4000-8000-000000000001")] * 2, ("candidates", "duplicate")),
        (
            [candidate(assigneeId="0193a6b2-0000-4000-8000-000000000001")],
            ("candidates[0].assigneeId", "not_applicable"),
        ),
        ([candidate(content="あ" * 2001)], ("candidates[0].content", "max_length")),
        ([candidate(kind="task")], ("candidates[0].kind", "format")),
    ],
)
def test_candidate_validation(
    as_: As, db: Connection, seed: SeedBase, candidates: list[Any], detail: tuple[str, str]
) -> None:
    # TC-11-13 (a)〜(d), and the other rules of 05 API-20
    response = confirm(as_("U1"), seed.meetings["M1"], candidates)

    assert [(d["field"], d["rule"]) for d in validation(response)] == [detail]
    assert count(db, "sessions") == 0


def test_errors_of_every_candidate_come_together(as_: As, seed: SeedBase) -> None:
    # 05 API-20 step 5: all the candidates' errors, and the session's own
    u = seed.users
    response = confirm(
        as_("U1"),
        seed.meetings["M3"],
        [candidate(content=""), todo(u["U4"]), todo(u["U2"], aiAssigneeUnconfirmed=True)],
        participantIds=[str(u["U4"])],
    )

    assert [(d["field"], d["rule"]) for d in validation(response)] == [
        ("participantIds", "not_participant"),
        ("candidates[0].content", "required"),
        ("candidates[1].assigneeId", "not_participant"),
        ("candidates[2].aiAssigneeUnconfirmed", "ai_estimate_unconfirmed"),
    ]


@pytest.mark.parametrize("who", ["U4", "U6"])
def test_non_participant_gets_403_whatever_the_body(as_: As, seed: SeedBase, who: str) -> None:
    # 05 API-20 step 1 comes first; a missing or malformed meeting ID gets the same answer
    client = as_(who)
    bad_body = {"sessionId": "x"}
    url = "/api/v1/meetings/{}/sessions/confirmed"
    answers = [
        confirm(client, seed.meetings["M3"]),
        client.post(
            url.format(seed.meetings["M3"]), json=bad_body, headers={"X-Requested-With": "fetch"}
        ),
        confirm(client, uuid.uuid4()),
        confirm(client, "not-a-uuid"),
    ]

    assert [a.json() for a in answers] == [FORBIDDEN] * 4


def test_write_needs_the_csrf_header(as_: As, seed: SeedBase) -> None:
    client = as_("U1")
    response = client.post(f"/api/v1/meetings/{seed.meetings['M1']}/sessions/confirmed", json={})
    assert response.json()["error"]["code"] == "E-CSRF"


# Carry-over (04 T-10 持ち越しの加算; TC-26-*, TC-U-13)


def test_new_todo_starts_at_zero(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-26-01 (R-26-1)
    confirm(as_("U1"), seed.meetings["M1"], [todo(seed.users["U2"], "X")])
    assert carryover(db, "X") == 0


def test_each_later_session_adds_one(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-26-02 (R-26-2)
    client, m1 = as_("U1"), seed.meetings["M1"]
    confirm(client, m1, [todo(seed.users["U2"], "X")], held_on="2026-10-06")
    confirm(client, m1, held_on="2026-10-13")
    confirm(client, m1, held_on="2026-10-20")

    assert carryover(db, "X") == 2


def test_done_todo_is_not_carried(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-26-03 (R-26-4); API-25 arrives in task 22, so the progress is set directly
    client, m1 = as_("U1"), seed.meetings["M1"]
    confirm(client, m1, [todo(seed.users["U2"], "X")], held_on="2026-10-06")
    db.execute(text("UPDATE items SET progress = 'done' WHERE content = 'X'"))

    confirm(client, m1, held_on="2026-10-13")

    assert carryover(db, "X") == 0


def test_earlier_session_confirmed_later_does_not_carry(
    as_: As, db: Connection, seed: SeedBase
) -> None:
    # TC-26-04 (R-26-5)
    client, m1 = as_("U1"), seed.meetings["M1"]
    confirm(client, m1, [todo(seed.users["U2"], "X")], held_on="2026-10-13")

    confirm(client, m1, held_on="2026-10-06")

    assert carryover(db, "X") == 0


def test_other_meeting_does_not_carry(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-26-05 (AC-26-5)
    client = as_("U1")
    confirm(client, seed.meetings["M1"], [todo(seed.users["U2"], "X")], held_on="2026-10-13")

    confirm(client, seed.meetings["M3"], held_on="2026-10-20")

    assert carryover(db, "X") == 0


def test_reopened_todo_keeps_its_count(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-26-07 (R-26-6): done with 1, back to doing, then the next session
    client, m1 = as_("U1"), seed.meetings["M1"]
    confirm(client, m1, [todo(seed.users["U2"], "X")], held_on="2026-10-06")
    confirm(client, m1, held_on="2026-10-13")
    db.execute(text("UPDATE items SET progress = 'done' WHERE content = 'X'"))
    db.execute(text("UPDATE items SET progress = 'doing' WHERE content = 'X'"))

    confirm(client, m1, held_on="2026-10-20")

    assert carryover(db, "X") == 2


def test_carry_over_picks_only_open_todos_of_earlier_sessions(
    as_: As, db: Connection, seed: SeedBase, clock: Clock
) -> None:
    # TC-U-13: same meeting, open, earlier in (held_on, created_at, id) order; nothing else.
    # The items' updated_by / updated_at stay as they were.
    client, m1, u2 = as_("U1"), seed.meetings["M1"], seed.users["U2"]
    confirm(
        client,
        m1,
        [
            todo(u2, "earlier todo"),
            todo(u2, "earlier doing"),
            todo(u2, "earlier done"),
            candidate("decision", "earlier decision"),
            candidate("open", "earlier open"),
        ],
        held_on="2026-10-13",
    )
    db.execute(text("UPDATE items SET progress = 'doing' WHERE content = 'earlier doing'"))
    db.execute(text("UPDATE items SET progress = 'done' WHERE content = 'earlier done'"))
    clock.advance(minutes=1)
    confirm(client, m1, [todo(u2, "same day, created before")], held_on="2026-10-20")
    confirm(client, m1, [todo(u2, "later")], held_on="2026-10-27")
    confirm(client, seed.meetings["M2"], [todo(u2, "other meeting")], held_on="2026-10-06")
    clock.advance(minutes=1)

    confirm(client, m1, [todo(u2, "new")], held_on="2026-10-20")

    counts: dict[str, int] = dict(
        db.execute(text("SELECT content, carryover_count FROM items")).all()
    )
    assert counts == {
        # +1 from 10-20 (first), +1 from 10-27, +1 from 10-20 (second)
        "earlier todo": 3,
        "earlier doing": 3,
        "earlier done": 0,
        "earlier decision": 0,
        "earlier open": 0,
        # +1 from 10-27, +1 from the second 10-20, which was created after it
        "same day, created before": 2,
        "later": 0,
        "other meeting": 0,
        "new": 0,
    }
    untouched = db.execute(
        text("SELECT DISTINCT updated_at FROM items WHERE content LIKE 'earlier%'")
    ).scalars()
    assert list(untouched) == [NOW]


# Two confirmations at once (TC-11-14, 05 API-20 step 2) need committed data and separate
# connections, outside the per-test transaction.

TABLES_BY_DEPENDENCY = [
    "items",
    "excluded_candidates",
    "candidates",
    "session_participants",
    "sessions",
    "meeting_participants",
    "meetings",
    "user_call_names",
    "auth_sessions",
    "users",
]


@pytest.fixture
def committed() -> Iterator[SeedBase]:
    with get_engine().begin() as connection:
        seed = insert_seed_base(connection)
    yield seed
    with get_engine().begin() as connection:
        for table in TABLES_BY_DEPENDENCY:
            connection.execute(text(f"DELETE FROM {table}"))


def run_confirm(seed: SeedBase, held_on: str, candidates: list[Any]) -> uuid.UUID:
    body = ConfirmSession.model_validate(
        {
            "sessionId": str(uuid.uuid4()),
            "heldOn": held_on,
            "participantIds": [],
            "rawText": "原文",
            "candidates": candidates,
        }
    )
    with Session(get_engine()) as session:
        user = session.get_one(User, seed.users["U1"])
        return confirm_session(session, user, seed.meetings["M1"], body, NOW)


def committed_carryover() -> int:
    with get_engine().connect() as connection:
        n: int = connection.execute(text("SELECT carryover_count FROM items")).scalar_one()
        return n


def test_concurrent_confirmations_each_carry_over_once(committed: SeedBase) -> None:
    # TC-11-14
    run_confirm(committed, "2026-10-13", [todo(committed.users["U2"], "X")])
    start = threading.Barrier(2)

    def confirm_at_once(held_on: str) -> uuid.UUID:
        start.wait()
        return run_confirm(committed, held_on, [])

    with ThreadPoolExecutor(2) as pool:
        created = list(pool.map(confirm_at_once, ["2026-10-20", "2026-10-27"]))

    assert len(set(created)) == 2
    assert committed_carryover() == 2


def test_confirmation_waits_for_the_meeting_lock(committed: SeedBase) -> None:
    # 05 API-20 step 2: while another transaction holds the meeting row, a confirmation waits.
    # FOR NO KEY UPDATE blocks the service's FOR UPDATE but not the FOR KEY SHARE that inserting
    # a session takes for its foreign key, so the wait comes from the service's own lock.
    run_confirm(committed, "2026-10-13", [todo(committed.users["U2"], "X")])
    with get_engine().connect() as holder:
        holder.execute(
            text("SELECT id FROM meetings WHERE id = :m FOR NO KEY UPDATE"),
            {"m": committed.meetings["M1"]},
        )
        with ThreadPoolExecutor(1) as pool:
            waiting = pool.submit(run_confirm, committed, "2026-10-20", [])
            time.sleep(0.5)
            assert not waiting.done()
            holder.rollback()
            waiting.result(timeout=10)

    assert committed_carryover() == 1
