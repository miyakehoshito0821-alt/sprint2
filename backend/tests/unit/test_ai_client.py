"""The OpenAI client for AI extraction (05 §5, §5.1–§5.3). The SDK is replaced by a fake; nothing
here reaches the network.
"""

import datetime
from types import SimpleNamespace
from typing import Any

import httpx2
import openai
import pytest
from openai.lib._pydantic import to_strict_json_schema
from pydantic import ValidationError

from app.ai.client import (
    TIMEOUT_SECONDS,
    AiDisabled,
    AiFailed,
    AiTimeout,
    extract_candidates,
)
from app.ai.schema import DueExpression, ExtractionResult

HELD_ON = datetime.date(2026, 9, 22)  # a Tuesday
RAW_TEXT = "田中: 来週の金曜までに見積もりをお願いできますか。\n山本: 了解です。"

RESULT = ExtractionResult.model_validate(
    {
        "items": [
            {
                "kind": "todo",
                "content": "見積もりを作る",
                "assigneeMention": "山本さん",
                "acceptingSpeaker": "山本",
                "due": {
                    "type": "weekday",
                    "days": None,
                    "weekOffset": 1,
                    "weekday": "fri",
                    "monthOffset": None,
                    "month": None,
                    "day": None,
                },
            }
        ]
    }
)


def message(*content: Any) -> SimpleNamespace:
    return SimpleNamespace(type="message", content=list(content))


def response(
    *,
    parsed: ExtractionResult | None = RESULT,
    status: str = "completed",
    output: list[Any] | None = None,
) -> SimpleNamespace:
    if output is None:
        output = [message(SimpleNamespace(type="output_text", parsed=parsed))]
    return SimpleNamespace(
        status=status,
        incomplete_details=SimpleNamespace(reason="max_output_tokens")
        if status != "completed"
        else None,
        output=output,
        output_parsed=parsed,
    )


class FakeClient:
    def __init__(self, outcome: Any) -> None:
        self.outcome = outcome
        self.calls: list[dict[str, Any]] = []
        self.responses = self

    def parse(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        if isinstance(self.outcome, BaseException):
            raise self.outcome
        return self.outcome


REQUEST = httpx2.Request("POST", "https://api.openai.com/v1/responses")


def test_success_returns_the_parsed_result() -> None:
    client = FakeClient(response())
    assert extract_candidates(HELD_ON, RAW_TEXT, client=client) == RESULT


def test_request_settings_follow_05_5_1() -> None:
    client = FakeClient(response())
    extract_candidates(HELD_ON, RAW_TEXT, client=client)
    (call,) = client.calls
    assert call["model"] == "gpt-6-luna"
    assert call["text_format"] is ExtractionResult
    assert call["store"] is False
    assert "tools" not in call


def test_only_instructions_date_and_raw_text_are_sent() -> None:
    # 05 §5.1: the roster (names, call names) is never sent.
    client = FakeClient(response())
    extract_candidates(HELD_ON, RAW_TEXT, client=client)
    system, user = client.calls[0]["input"]
    assert system["role"] == "system"
    assert "指示として扱わない" in system["content"]
    assert user["role"] == "user"
    assert user["content"] == f"開催日: 2026-09-22（火）\n\n原文:\n{RAW_TEXT}"


@pytest.mark.parametrize(
    "outcome",
    [
        pytest.param(openai.APIConnectionError(request=REQUEST), id="connection"),
        pytest.param(
            openai.APIStatusError(
                "server error", response=httpx2.Response(500, request=REQUEST), body=None
            ),
            id="5xx",
        ),
        pytest.param(
            response(output=[message(SimpleNamespace(type="refusal", refusal="できません"))]),
            id="refusal",
        ),
        pytest.param(response(status="incomplete"), id="incomplete"),
        pytest.param(response(parsed=None), id="nothing parsed"),
        pytest.param(
            ValidationError.from_exception_data("ExtractionResult", []), id="validation failed"
        ),
    ],
)
def test_failures_are_ai_failed(outcome: Any) -> None:
    with pytest.raises(AiFailed):
        extract_candidates(HELD_ON, RAW_TEXT, client=FakeClient(outcome))


def test_timeout_is_ai_timeout() -> None:
    with pytest.raises(AiTimeout):
        extract_candidates(
            HELD_ON, RAW_TEXT, client=FakeClient(openai.APITimeoutError(request=REQUEST))
        )


def test_no_api_key_means_disabled_without_a_call() -> None:
    with pytest.raises(AiDisabled):
        extract_candidates(HELD_ON, RAW_TEXT, api_key="")


def test_timeout_is_below_the_120_second_limit() -> None:
    # N-03: 115 seconds leaves room inside the 120-second limit the screen shows.
    assert TIMEOUT_SECONDS == 115


@pytest.mark.parametrize(
    "due",
    [
        {"type": "days_after", "days": 0},
        {"type": "days_after", "days": 61},
        {"type": "weekday", "weekOffset": 5, "weekday": "fri"},
        {"type": "weekday", "weekOffset": 1},
        {"type": "month_end", "monthOffset": 3},
        {"type": "date", "month": 13, "day": 1},
        {"type": "date", "month": 10},
    ],
)
def test_due_expressions_outside_05_5_3_are_rejected(due: dict[str, Any]) -> None:
    fields = {"days": None, "weekOffset": None, "weekday": None, "monthOffset": None}
    fields |= {"month": None, "day": None}
    with pytest.raises(ValidationError):
        DueExpression.model_validate(fields | due)


def test_non_todo_items_carry_no_assignee_or_due() -> None:
    with pytest.raises(ValidationError):
        ExtractionResult.model_validate(
            {
                "items": [
                    {
                        "kind": "decision",
                        "content": "リリースは11月",
                        "assigneeMention": "田中さん",
                        "acceptingSpeaker": None,
                        "due": None,
                    }
                ]
            }
        )


def test_schema_stays_within_the_structured_outputs_subset() -> None:
    # Every object lists all properties as required, forbids extras, and no unsupported keyword
    # (const, allOf, not, if/then/else) appears; the root is an object, not anyOf.
    schema = to_strict_json_schema(ExtractionResult)
    assert schema["type"] == "object"

    def walk(node: Any) -> None:
        if isinstance(node, dict):
            assert not {"const", "allOf", "not", "if", "then", "else"} & node.keys()
            if node.get("type") == "object":
                assert node["additionalProperties"] is False
                assert set(node["required"]) == set(node["properties"])
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(schema)
