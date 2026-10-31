"""05 API-20 step 5: the candidate rules, without a database (R-10-7, R-11-3〜R-11-6)."""

import datetime
import uuid
from typing import Any

from app.schemas.sessions import CandidateIn
from app.services.confirm import candidate_errors

NOW = datetime.datetime(2026, 10, 19, 1, 0, tzinfo=datetime.UTC)
ACTIVE, INACTIVE, OUTSIDER = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
MEMBERS = {ACTIVE: True, INACTIVE: False}


def candidate(**values: Any) -> CandidateIn:
    defaults: dict[str, Any] = {
        "id": uuid.uuid4(),
        "kind": "decision",
        "content": "リリース日を11月1日にする",
        "assignee_id": None,
        "due_on": None,
        "ai_assignee_unconfirmed": False,
        "ai_due_unconfirmed": False,
        "source": "manual",
        "excluded_at": None,
    }
    return CandidateIn(**(defaults | values))


def rules(*candidates: CandidateIn) -> list[tuple[str, str]]:
    return [(e["field"], e["rule"]) for e in candidate_errors(candidates, MEMBERS, NOW)]


def test_valid_candidates_of_each_kind() -> None:
    todo = candidate(kind="todo", assignee_id=ACTIVE, due_on=datetime.date(2026, 10, 30))
    assert rules(candidate(), todo, candidate(kind="open")) == []


def test_todo_needs_an_active_participant() -> None:
    # R-11-3, R-11-5, R-10-7
    assert rules(
        candidate(kind="todo"),
        candidate(kind="todo", assignee_id=OUTSIDER),
        candidate(kind="todo", assignee_id=INACTIVE),
    ) == [
        ("candidates[0].assigneeId", "required"),
        ("candidates[1].assigneeId", "not_participant"),
        ("candidates[2].assigneeId", "inactive_user"),
    ]


def test_blank_content_and_fields_that_do_not_apply() -> None:
    # R-11-4; only a ToDo has an assignee and a due date
    assert rules(
        candidate(content=""),
        candidate(kind="open", assignee_id=ACTIVE, due_on=datetime.date(2026, 10, 30)),
    ) == [
        ("candidates[0].content", "required"),
        ("candidates[1].assigneeId", "not_applicable"),
        ("candidates[1].dueOn", "not_applicable"),
    ]


def test_unconfirmed_ai_estimates() -> None:
    # R-11-6
    todo = candidate(
        kind="todo", assignee_id=ACTIVE, ai_assignee_unconfirmed=True, ai_due_unconfirmed=True
    )
    assert rules(todo) == [
        ("candidates[0].aiAssigneeUnconfirmed", "ai_estimate_unconfirmed"),
        ("candidates[0].aiDueUnconfirmed", "ai_estimate_unconfirmed"),
    ]


def test_every_error_carries_the_candidate_index() -> None:
    errors = candidate_errors([candidate(), candidate(content="")], MEMBERS, NOW)
    assert errors == [{"field": "candidates[1].content", "rule": "required", "index": 1}]


def test_an_excluded_candidate_is_only_checked_for_its_time() -> None:
    # An excluded candidate may be blank, unassigned or still marked; excludedAt must be before
    # now + 5 minutes.
    excluded = candidate(kind="todo", content="", ai_assignee_unconfirmed=True, excluded_at=NOW)
    just_before = candidate(excluded_at=NOW + datetime.timedelta(minutes=4, seconds=59))
    at_the_limit = candidate(excluded_at=NOW + datetime.timedelta(minutes=5))

    assert rules(excluded, just_before, at_the_limit) == [("candidates[2].excludedAt", "range")]
