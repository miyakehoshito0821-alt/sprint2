"""T-07, T-08, T-10, T-11 after `alembic upgrade head` (04 §3; 07 §3 TC-U-07, TC-U-08, TC-U-11,
TC-U-12). Rows are inserted directly, not through the operations."""

import uuid
from typing import Any

import pytest
from sqlalchemy import Connection, inspect, text
from sqlalchemy.exc import DataError, IntegrityError

from tests.seed import SeedBase


def insert_session(db: Connection, seed: SeedBase, **values: Any) -> uuid.UUID:
    u1 = seed.users["U1"]
    row = {
        "meeting_id": seed.meetings["M1"],
        "held_on": "2026-10-20",
        "status": "confirmed",
        "raw_text": "原文",
        "created_by": u1,
        "updated_by": u1,
        "confirmed_by": u1,
        "confirmed_at": "2026-10-20T05:00:00Z",
    } | values
    columns = ", ".join(row)
    params = ", ".join(f":{c}" for c in row)
    query = text(f"INSERT INTO sessions ({columns}) VALUES ({params}) RETURNING id")
    session_id: uuid.UUID = db.execute(query, row).scalar_one()
    return session_id


def insert_item(db: Connection, seed: SeedBase, session_id: uuid.UUID, **values: Any) -> None:
    row = {
        "meeting_id": seed.meetings["M1"],
        "session_id": session_id,
        "kind": "decision",
        "content": "決定",
        "assignee_id": None,
        "progress": None,
        "resolved": None,
        "position": 0,
        "updated_by": seed.users["U1"],
    } | values
    columns = ", ".join(row)
    params = ", ".join(f":{c}" for c in row)
    db.execute(text(f"INSERT INTO items ({columns}) VALUES ({params})"), row)


def rejected(db: Connection, insert: Any) -> None:
    # A constraint (IntegrityError) or a varchar length (DataError) turns the row away.
    with pytest.raises((IntegrityError, DataError)), db.begin_nested():
        insert()


def test_tables_exist(db: Connection) -> None:
    tables = set(inspect(db).get_table_names())
    assert {"sessions", "session_participants", "items", "excluded_candidates"} <= tables


def test_session_confirmation_pair(db: Connection, seed: SeedBase) -> None:
    # TC-U-07 (R-11-2)
    rejected(db, lambda: insert_session(db, seed, confirmed_by=None))
    rejected(db, lambda: insert_session(db, seed, status="draft"))
    rejected(db, lambda: insert_session(db, seed, status="published"))
    insert_session(db, seed, status="draft", confirmed_by=None, confirmed_at=None)
    insert_session(db, seed)


def test_session_raw_text_length(db: Connection, seed: SeedBase) -> None:
    # TC-U-08 (R-06-3), counted in code points
    rejected(db, lambda: insert_session(db, seed, raw_text=""))
    rejected(db, lambda: insert_session(db, seed, raw_text="😀" * 50001))
    insert_session(db, seed, raw_text="😀" * 50000)


def test_item_fields_follow_the_kind(db: Connection, seed: SeedBase) -> None:
    # TC-U-11 (R-11-3, R-12-3)
    s = insert_session(db, seed)
    u2 = seed.users["U2"]
    rejected(db, lambda: insert_item(db, seed, s, kind="todo", progress="todo"))
    rejected(db, lambda: insert_item(db, seed, s, kind="open"))
    rejected(db, lambda: insert_item(db, seed, s, kind="decision", progress="todo"))
    rejected(db, lambda: insert_item(db, seed, s, kind="open", resolved=False, carryover_count=1))
    rejected(db, lambda: insert_item(db, seed, s, content="  "))
    insert_item(db, seed, s, kind="todo", assignee_id=u2, progress="todo", position=0)
    insert_item(db, seed, s, kind="open", resolved=False, position=1)
    insert_item(db, seed, s, kind="decision", position=2)


def test_item_position_is_unique_in_its_session(db: Connection, seed: SeedBase) -> None:
    s = insert_session(db, seed)
    insert_item(db, seed, s)
    rejected(db, lambda: insert_item(db, seed, s))


def test_item_meeting_is_its_session_meeting(db: Connection, seed: SeedBase) -> None:
    # TC-U-12 (R-15-3, 04 Q26)
    s = insert_session(db, seed)
    rejected(db, lambda: insert_item(db, seed, s, meeting_id=seed.meetings["M2"]))


def test_excluded_candidate_may_be_blank(db: Connection, seed: SeedBase) -> None:
    s = insert_session(db, seed)
    query = text(
        "INSERT INTO excluded_candidates (session_id, kind, content, excluded_by, excluded_at)"
        " VALUES (:s, :kind, :content, :u, now())"
    )
    row = {"s": s, "kind": "todo", "content": "", "u": seed.users["U1"]}
    db.execute(query, row)
    rejected(db, lambda: db.execute(query, row | {"content": "あ" * 2001}))
    rejected(db, lambda: db.execute(query, row | {"kind": "task"}))


def test_confirmed_session_cannot_be_deleted_with_its_items(db: Connection, seed: SeedBase) -> None:
    # R-11-7: T-10 and T-11 keep their session (ON DELETE RESTRICT)
    s = insert_session(db, seed)
    insert_item(db, seed, s)
    rejected(db, lambda: db.execute(text("DELETE FROM sessions WHERE id = :s"), {"s": s}))
