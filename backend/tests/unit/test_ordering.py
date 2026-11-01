"""The order of ToDo and open items (07 TC-U-19: Q25, R-15-7 Scope 1, R-13-2) and API-25's input
rules (05 API-25 step 2), without a database."""

import datetime
import uuid
from typing import Any

import pytest

from app.models import Item
from app.services.items import meeting_todo_order, open_order, todo_order, update_errors

D = datetime.date
T = datetime.datetime(2026, 10, 19, 1, 0, tzinfo=datetime.UTC)
ID_1 = uuid.UUID("00000000-0000-4000-8000-000000000001")
ID_2 = uuid.UUID("00000000-0000-4000-8000-000000000002")


def origin(held_on: str, minutes: int = 0, session_id: uuid.UUID = ID_1) -> Any:
    return (D.fromisoformat(held_on), T + datetime.timedelta(minutes=minutes), session_id)


def test_todos_by_due_date_then_origin_then_position() -> None:
    # TC-13-03, TC-15-07: no due date last; the same due date by the origin session's
    # (held_on, created_at, id), oldest first; then by position
    rows = {
        "10-25 from 10-13 (P), pos 1": (D(2026, 10, 25), origin("2026-10-13"), 1),
        "no due date": (None, origin("2026-10-01"), 0),
        "10-21": (D(2026, 10, 21), origin("2026-10-20"), 0),
        "10-25 from 10-13 (Q)": (D(2026, 10, 25), origin("2026-10-13", minutes=5), 0),
        "10-25 from 10-06": (D(2026, 10, 25), origin("2026-10-06"), 3),
        "10-25 from 10-13 (P), pos 0": (D(2026, 10, 25), origin("2026-10-13"), 0),
        "10-25 from 10-13 (same time, larger id)": (
            D(2026, 10, 25),
            origin("2026-10-13", minutes=5, session_id=ID_2),
            0,
        ),
    }

    ordered = sorted(rows, key=lambda name: todo_order(*rows[name]))

    assert ordered == [
        "10-21",
        "10-25 from 10-06",
        "10-25 from 10-13 (P), pos 0",
        "10-25 from 10-13 (P), pos 1",
        "10-25 from 10-13 (Q)",
        "10-25 from 10-13 (same time, larger id)",
        "no due date",
    ]


def test_todos_without_due_dates_keep_the_origin_order() -> None:
    later, earlier = (None, origin("2026-10-13"), 0), (None, origin("2026-10-06"), 5)
    assert sorted([later, earlier], key=lambda r: todo_order(*r)) == [earlier, later]


def test_meeting_todos_by_due_date_then_carry_over_then_origin() -> None:
    # TC-U-19 for API-22 in Scope 2 (R-15-7, 05 API-22 step 3, F-26): within a due date, the most
    # carried over first; the same count by the origin session, oldest first; then by position
    rows = {
        "10-25, carried 0, from 10-06": (D(2026, 10, 25), 0, origin("2026-10-06"), 0),
        "10-25, carried 2, from 10-13": (D(2026, 10, 25), 2, origin("2026-10-13"), 0),
        "no due date, carried 5": (None, 5, origin("2026-10-01"), 0),
        "10-25, carried 1, from 10-13": (D(2026, 10, 25), 1, origin("2026-10-13"), 0),
        "10-21, carried 0": (D(2026, 10, 21), 0, origin("2026-10-20"), 0),
        "10-25, carried 0, from 10-13 pos 1": (D(2026, 10, 25), 0, origin("2026-10-13"), 1),
        "10-25, carried 0, from 10-13 pos 0": (D(2026, 10, 25), 0, origin("2026-10-13"), 0),
    }

    ordered = sorted(rows, key=lambda name: meeting_todo_order(*rows[name]))

    assert ordered == [
        "10-21, carried 0",
        "10-25, carried 2, from 10-13",
        "10-25, carried 1, from 10-13",
        "10-25, carried 0, from 10-06",
        "10-25, carried 0, from 10-13 pos 0",
        "10-25, carried 0, from 10-13 pos 1",
        "no due date, carried 5",
    ]


def test_open_items_by_origin_then_position() -> None:
    rows = [(origin("2026-10-13"), 0), (origin("2026-10-06"), 2), (origin("2026-10-06"), 1)]
    assert sorted(rows, key=lambda r: open_order(*r)) == [rows[2], rows[1], rows[0]]


ACTIVE, INACTIVE, OUTSIDER = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
MEMBERS = {ACTIVE: True, INACTIVE: False}


@pytest.mark.parametrize(
    ("kind", "changes", "expected"),
    [
        ("todo", {"progress": "doing", "due_on": None, "assignee_id": ACTIVE}, []),
        ("open", {"resolved": True}, []),
        ("todo", {}, [("", "empty_update")]),  # TC-12-08 (c)
        ("todo", {"resolved": True}, [("resolved", "not_applicable")]),  # TC-12-08 (a)
        ("open", {"progress": "done"}, [("progress", "not_applicable")]),  # TC-12-08 (b)
        (
            "decision",
            {"assignee_id": ACTIVE, "due_on": None},
            [("assigneeId", "not_applicable"), ("dueOn", "not_applicable")],
        ),
        ("todo", {"assignee_id": None}, [("assigneeId", "required")]),  # TC-12-03
        ("todo", {"assignee_id": OUTSIDER}, [("assigneeId", "not_participant")]),
        ("todo", {"assignee_id": INACTIVE}, [("assigneeId", "inactive_user")]),
        ("todo", {"progress": None}, [("progress", "format")]),
        ("open", {"resolved": None}, [("resolved", "format")]),
        ("decision", {"content": None}, [("content", "required")]),  # R-20-4
        # TC-11-09, updated for Scope 2 (F-20): content is no longer not_editable
        ("decision", {"content": "直した決定"}, []),  # every kind
        ("open", {"content": "直した未決"}, []),
        ("todo", {"content": "直した ToDo"}, []),
    ],
)
def test_update_errors(kind: str, changes: dict[str, Any], expected: list[tuple[str, str]]) -> None:
    errors = update_errors(Item(kind=kind), changes, MEMBERS)
    assert [(e["field"], e["rule"]) for e in errors] == expected
