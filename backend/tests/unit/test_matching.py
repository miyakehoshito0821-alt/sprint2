"""05 §5.3 担当者の照合 and 期限の計算, with the model's output fixed (07 §2.7 V3; TC-U-15,
TC-U-16). The participants are SEED-BASE's M1 (eight people, roster call names)."""

import datetime
import uuid
from typing import Any

import pytest

from app.ai.schema import DueExpression, ExtractionResult
from app.services.extraction import to_candidates
from app.services.matching import Person, due_date, match_assignee, normalize
from tests.seed import USERS

IDS = {key: uuid.uuid4() for key, *_ in USERS}
M1 = [Person(IDS[key], name, call_names) for key, name, _, _, _, call_names in USERS]
TUESDAY = datetime.date(2026, 10, 20)


def due(type_: str, **values: Any) -> DueExpression:
    fields = {"days", "weekOffset", "weekday", "monthOffset", "month", "day"}
    return DueExpression.model_validate({"type": type_} | dict.fromkeys(fields) | values)


@pytest.mark.parametrize(
    ("mention", "speaker", "expected"),
    [
        ("高橋さん", None, "U8"),  # TC-07-03
        ("小林さん", None, None),  # TC-07-04: nobody
        ("佐藤さん", None, None),  # TC-07-11, TC-07-18 (a): U2 and U3
        ("法務の木村さん", None, None),  # TC-07-12 (a)
        ("各チーム", None, None),  # TC-07-12 (b)
        ("全員", None, None),  # TC-07-12 (c)
        ("佐藤さん", "佐藤 めぐみ", "U3"),  # TC-07-15
        ("ヤマちゃん", None, "U5"),  # TC-07-17
        ("山ちゃん", None, None),  # TC-07-18 (b): not the call name
        ("健太くん", "佐藤 めぐみ", None),  # TC-07-19: the speaker and the mention disagree
        (None, "佐藤 めぐみ", "U3"),  # speaker only
        (None, "佐藤めぐみ", "U3"),  # the name without its space
        ("田中 大輔", None, "U1"),  # the name itself
        ("ﾔﾏちゃん", None, "U5"),  # NFKC: half-width katakana
        ("高橋 さん", None, "U8"),  # spaces are removed before comparing
        ("高橋さん", "小林", None),  # a speaker who is nobody: the mention alone does not decide
        (None, None, None),
    ],
)
def test_match_assignee(mention: str | None, speaker: str | None, expected: str | None) -> None:
    # TC-U-15
    assert match_assignee(mention, speaker, M1) == (IDS[expected] if expected else None)


def test_normalize() -> None:
    assert normalize(" 佐藤　めぐみ\n") == "佐藤めぐみ"
    assert normalize("ＡＢＣ１２３") == "ABC123"


@pytest.mark.parametrize(
    ("held_on", "expression", "expected"),
    [
        (TUESDAY, due("weekday", weekOffset=1, weekday="fri"), "2026-10-30"),  # TC-07-05
        (
            datetime.date(2026, 9, 29),
            due("weekday", weekOffset=2, weekday="fri"),
            "2026-10-16",
        ),  # TC-07-13 (a)
        (datetime.date(2026, 10, 13), due("days_after", days=2), "2026-10-15"),  # TC-07-13 (b)
        (TUESDAY, due("ambiguous"), None),  # TC-07-16
        (TUESDAY, due("weekday", weekOffset=0, weekday="mon"), None),  # TC-07-20 (a)
        (TUESDAY, due("month_end", monthOffset=0), "2026-10-31"),  # TC-07-20 (b)
        (TUESDAY, due("date", month=10, day=1), "2027-10-01"),  # TC-07-20 (c)
        (TUESDAY, due("date", month=2, day=30), None),  # TC-07-20 (d)
        (TUESDAY, due("weekday", weekOffset=0, weekday="tue"), "2026-10-20"),  # D itself
        (TUESDAY, due("weekday", weekOffset=0, weekday="sun"), "2026-10-25"),
        (TUESDAY, due("date", month=10, day=20), "2026-10-20"),
        (datetime.date(2026, 12, 15), due("month_end", monthOffset=2), "2027-02-28"),
        (datetime.date(2026, 12, 15), due("date", month=1, day=5), "2027-01-05"),
        (TUESDAY, None, None),
    ],
)
def test_due_date(
    held_on: datetime.date, expression: DueExpression | None, expected: str | None
) -> None:
    # TC-U-16
    assert due_date(expression, held_on) == (
        datetime.date.fromisoformat(expected) if expected else None
    )


def test_estimates_are_marked() -> None:
    # TC-07-06 (BE, R-07-4): a matched assignee and a computed date are marked; the rest not
    result = ExtractionResult.model_validate(
        {
            "items": [
                {
                    "kind": "todo",
                    "content": "見積もり",
                    "assigneeMention": "ヤマちゃん",
                    "acceptingSpeaker": None,
                    "due": due("days_after", days=3).model_dump(by_alias=True),
                },
                {
                    "kind": "todo",
                    "content": "確認",
                    "assigneeMention": "佐藤さん",
                    "acceptingSpeaker": None,
                    "due": due("ambiguous").model_dump(by_alias=True),
                },
                {
                    "kind": "open",
                    "content": "未決",
                    "assigneeMention": None,
                    "acceptingSpeaker": None,
                    "due": None,
                },
            ]
        }
    )

    candidates = to_candidates(result, M1, TUESDAY)

    assert [
        (c.kind, c.assignee_id, c.due_on, c.ai_assignee_unconfirmed, c.ai_due_unconfirmed)
        for c in candidates
    ] == [
        ("todo", IDS["U5"], datetime.date(2026, 10, 23), True, True),
        ("todo", None, None, False, False),
        ("open", None, None, False, False),
    ]
