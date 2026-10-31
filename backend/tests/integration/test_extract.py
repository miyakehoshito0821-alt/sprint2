"""API-17 AI 抽出 against the database (07 §2.7 TC-07-* on BE, TC-06-06 and TC-08-02 on API-17).
The OpenAI SDK is replaced: the extractor is overridden with `extract_candidates` on a fake client,
so the real classification of failures (05 §5.1) is used and nothing reaches the network.
"""

import functools
import logging
import pathlib
from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any

import httpx2
import openai
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, text

from app.ai.client import extract_candidates, get_extractor
from app.ai.schema import ExtractionResult
from app.main import app
from tests.api_client import FETCH, As, confirm, todo
from tests.seed import SeedBase
from tests.unit.test_ai_client import FakeClient, message, response

SAMPLES = pathlib.Path(__file__).parents[3] / "docs" / "samples"
RAW_TEXT = "田中: 来週の金曜までに見積もりをお願いできますか。\n高橋: 了解です。"
REQUEST = httpx2.Request("POST", "https://api.openai.com/v1/responses")


def item(kind: str, content: str, mention: str | None = None, due: Any = None) -> dict[str, Any]:
    return {
        "kind": kind,
        "content": content,
        "assigneeMention": mention,
        "acceptingSpeaker": None,
        "due": due,
    }


def result(*items: dict[str, Any]) -> ExtractionResult:
    return ExtractionResult.model_validate({"items": list(items)})


THREE_KINDS = result(
    item("decision", "リリースは11月1日"),
    item(
        "todo",
        "見積もりを作る",
        "高橋さん",
        {
            "type": "weekday",
            "days": None,
            "weekOffset": 1,
            "weekday": "fri",
            "monthOffset": None,
            "month": None,
            "day": None,
        },
    ),
    item("open", "通知の文面"),
)


class Ai:
    """Sets the outcome the fake SDK gives, and whether an API key is registered."""

    def __init__(self) -> None:
        self.client = FakeClient(response(parsed=THREE_KINDS))
        self.key = True
        app.dependency_overrides[get_extractor] = self._extractor

    def _extractor(self) -> Any:
        return functools.partial(extract_candidates, client=self.client) if self.key else None

    def returns(self, parsed: ExtractionResult) -> None:
        self.client.outcome = response(parsed=parsed)

    def gives(self, outcome: Any) -> None:
        self.client.outcome = outcome


@pytest.fixture
def ai(client: TestClient, db: Connection) -> Iterator[Ai]:
    """AI extraction enabled (T-04) with a fake key and SDK. The client fixture clears the
    override afterwards."""
    db.execute(text("UPDATE system_settings SET ai_extraction_enabled = true"))
    yield Ai()


def extract(
    client: TestClient, meeting_id: Any, held_on: str = "2026-10-20", raw_text: str = RAW_TEXT
) -> httpx2.Response:
    body = {"heldOn": held_on, "rawText": raw_text}
    return client.post(f"/api/v1/meetings/{meeting_id}/extractions", json=body, headers=FETCH)


def error_code(response: httpx2.Response) -> tuple[int, str]:
    return response.status_code, response.json()["error"]["code"]


def row_counts(db: Connection) -> tuple[int, ...]:
    tables = ["sessions", "session_participants", "items", "excluded_candidates"]
    return tuple(db.execute(text(f"SELECT count(*) FROM {t}")).scalar_one() for t in tables)


def test_extract_returns_candidates_without_writing(
    as_: As, db: Connection, seed: SeedBase, ai: Ai
) -> None:
    # TC-07-01 (R-07-7), with the assignee matched and the due date computed (TC-07-03, 05)
    before = row_counts(db)

    response = extract(as_("U1"), seed.meetings["M1"])

    assert response.status_code == 200
    assert response.json() == {
        "candidates": [
            {
                "kind": "decision",
                "content": "リリースは11月1日",
                "assigneeId": None,
                "dueOn": None,
                "aiAssigneeUnconfirmed": False,
                "aiDueUnconfirmed": False,
                "source": "ai",
            },
            {
                "kind": "todo",
                "content": "見積もりを作る",
                "assigneeId": str(seed.users["U8"]),
                "dueOn": "2026-10-30",
                "aiAssigneeUnconfirmed": True,
                "aiDueUnconfirmed": True,
                "source": "ai",
            },
            {
                "kind": "open",
                "content": "通知の文面",
                "assigneeId": None,
                "dueOn": None,
                "aiAssigneeUnconfirmed": False,
                "aiDueUnconfirmed": False,
                "source": "ai",
            },
        ]
    }
    assert row_counts(db) == before
    # 05 §5.1: the date and the raw text as sent
    assert (
        ai.client.calls[0]["input"][1]["content"]
        == f"開催日: 2026-10-20（火）\n\n原文:\n{RAW_TEXT}"
    )


def test_only_active_participants_of_the_meeting_are_matched(
    as_: As, db: Connection, seed: SeedBase, ai: Ai
) -> None:
    # 05 §5.3 step 1: U4 is not in M3; U7 is in M1 but inactive
    db.execute(text("UPDATE users SET is_active = false WHERE id = :u"), {"u": seed.users["U7"]})
    ai.returns(result(item("todo", "A", "鈴木さん"), item("todo", "B", "中村さん")))
    client = as_("U1")

    in_m3 = extract(client, seed.meetings["M3"]).json()["candidates"]
    in_m1 = extract(client, seed.meetings["M1"]).json()["candidates"]

    assert [c["assigneeId"] for c in in_m3] == [None, None]
    assert [c["assigneeId"] for c in in_m1] == [str(seed.users["U4"]), None]


def test_timeout_is_504_and_logged(
    as_: As, seed: SeedBase, ai: Ai, caplog: pytest.LogCaptureFixture
) -> None:
    # TC-07-07 (BE). The 115 seconds are the SDK's timeout (tests/unit/test_ai_client.py); here
    # the SDK reports it at once.
    ai.gives(openai.APITimeoutError(request=REQUEST))

    with caplog.at_level(logging.WARNING):
        response = extract(as_("U1"), seed.meetings["M1"])

    assert error_code(response) == (504, "E-AI-TIMEOUT")
    (record,) = [r for r in caplog.records if r.name == "app.services.extraction"]
    logged = [getattr(record, field) for field in ("user", "operation", "code")]
    assert logged == [str(seed.users["U1"]), "extract", "E-AI-TIMEOUT"]


@pytest.mark.parametrize(
    "outcome",
    [
        pytest.param(openai.APIConnectionError(request=REQUEST), id="(a) exception"),
        pytest.param(
            response(output=[message(SimpleNamespace(type="refusal", refusal="できません"))]),
            id="(b) refusal",
        ),
        pytest.param(response(status="incomplete"), id="(c) incomplete"),
        pytest.param(response(parsed=None), id="(d) schema"),
    ],
)
def test_failures_are_502_and_logged_without_the_raw_text(
    as_: As, seed: SeedBase, ai: Ai, caplog: pytest.LogCaptureFixture, outcome: Any
) -> None:
    # TC-07-08 (BE), N-09
    ai.gives(outcome)

    with caplog.at_level(logging.DEBUG):
        response = extract(as_("U1"), seed.meetings["M1"])

    assert error_code(response) == (502, "E-AI-FAILED")
    logged = "\n".join(r.getMessage() + str(r.__dict__) for r in caplog.records)
    assert "E-AI-FAILED" in logged
    assert "見積もり" not in logged and "高橋" not in logged


def test_disabled_setting_or_missing_key(as_: As, db: Connection, seed: SeedBase, ai: Ai) -> None:
    # TC-07-09 (BE): (a) T-04 disabled, (b) enabled but no OPENAI_API_KEY; the AI is not called
    client = as_("U1")
    db.execute(text("UPDATE system_settings SET ai_extraction_enabled = false"))
    assert error_code(extract(client, seed.meetings["M1"])) == (409, "E-AI-DISABLED")

    db.execute(text("UPDATE system_settings SET ai_extraction_enabled = true"))
    ai.key = False
    assert error_code(extract(client, seed.meetings["M1"])) == (409, "E-AI-DISABLED")
    assert ai.client.calls == []


def test_existing_todos_are_left_alone(as_: As, db: Connection, seed: SeedBase, ai: Ai) -> None:
    # TC-07-14 (R-07-8, R-10-8): three open ToDo items in M1, the 10-20 sample as the raw text
    client, u2 = as_("U1"), seed.users["U2"]
    confirm(client, seed.meetings["M1"], [todo(u2, "A"), todo(u2, "B"), todo(u2, "C")])
    query = text("SELECT id, progress, updated_at, carryover_count FROM items ORDER BY id")
    before = db.execute(query).all()
    raw_text = (SAMPLES / "プロダクト定例_2026-10-20.txt").read_text(encoding="utf-8")

    response = extract(client, seed.meetings["M1"], raw_text=raw_text)

    assert response.status_code == 200
    assert db.execute(query).all() == before
    assert set(response.json()) == {"candidates"}


def test_candidates_are_trimmed_and_capped(as_: As, seed: SeedBase, ai: Ai) -> None:
    # TC-07-21 (05 API-17 step 7)
    ai.returns(
        result(
            item("decision", "  　"),
            item("decision", "あ" * 2500),
            *(item("open", f"未決{n}") for n in range(300)),
        )
    )

    candidates = extract(as_("U1"), seed.meetings["M1"]).json()["candidates"]

    assert len(candidates) == 300
    assert candidates[0]["content"] == "あ" * 2000
    assert all(c["content"].strip() for c in candidates)
    assert candidates[-1]["content"] == "未決298"


def test_non_participant_and_validation(as_: As, seed: SeedBase, ai: Ai) -> None:
    # TC-07-22: (a) U4 is not in M3 (b) a blank raw text
    forbidden = extract(as_("U4"), seed.meetings["M3"])
    assert error_code(forbidden) == (403, "E-FORBIDDEN")

    blank = extract(as_("U1"), seed.meetings["M1"], raw_text="")
    assert blank.status_code == 400
    assert blank.json()["error"]["details"] == [{"field": "rawText", "rule": "required"}]
    assert ai.client.calls == []


def test_ended_meeting(as_: As, db: Connection, seed: SeedBase, ai: Ai) -> None:
    # TC-06-06, API-17 part (R-06-6)
    db.execute(
        text("UPDATE meetings SET ended_at = now(), ended_by = :u WHERE id = :m"),
        {"u": seed.users["U1"], "m": seed.meetings["M3"]},
    )

    assert error_code(extract(as_("U1"), seed.meetings["M3"])) == (409, "E-MEETING-ENDED")


def test_switching_the_setting_switches_extraction(
    as_: As, db: Connection, seed: SeedBase, ai: Ai
) -> None:
    # TC-08-02, the API-17 part (AC-08-2)
    db.execute(text("UPDATE system_settings SET ai_extraction_enabled = false"))
    client = as_("U6")

    def set_enabled(enabled: bool) -> None:
        body = {"enabled": enabled}
        assert client.put("/api/v1/settings/ai-extraction", json=body, headers=FETCH).is_success

    set_enabled(True)
    assert extract(client, seed.meetings["M1"]).status_code == 200
    set_enabled(False)
    assert error_code(extract(client, seed.meetings["M1"])) == (409, "E-AI-DISABLED")
    updated_by = db.execute(text("SELECT updated_by FROM system_settings")).scalar_one()
    assert updated_by == seed.users["U6"]


def test_extraction_needs_the_csrf_header(as_: As, seed: SeedBase, ai: Ai) -> None:
    url = f"/api/v1/meetings/{seed.meetings['M1']}/extractions"
    response = as_("U1").post(url, json={"heldOn": "2026-10-20", "rawText": RAW_TEXT})
    assert error_code(response) == (403, "E-CSRF")
