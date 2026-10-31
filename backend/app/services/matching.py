"""05 §5.3: turning the model's output into candidates on the server — the assignee is matched
against the meeting's active participants, the due date computed from the meeting date. Pure
functions; the model never sees the roster and never computes a date (Q10).
"""

import calendar
import datetime
import unicodedata
import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from app.ai.schema import DueExpression

WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


@dataclass(frozen=True)
class Person:
    """An active participant of the meeting with their call names (T-01, T-02, T-06)."""

    id: uuid.UUID
    name: str
    call_names: Sequence[str] = ()


def normalize(text: str) -> str:
    """NFKC, then every space removed (full-width included)."""
    return "".join(unicodedata.normalize("NFKC", text).split())


def match_assignee(
    mention: str | None, speaker: str | None, people: Sequence[Person]
) -> uuid.UUID | None:
    """05 §5.3 担当者の照合, steps 2–4. None is 担当者不明."""
    mention = normalize(mention) if mention else ""
    speaker = normalize(speaker) if speaker else ""
    # Step 2: the accepting speaker is matched against the name only.
    by_speaker = [p.id for p in people if speaker and normalize(p.name) == speaker]
    # Step 3: the mention against the name and every call name.
    by_mention = [
        p.id
        for p in people
        if mention and mention in {normalize(p.name), *(normalize(c) for c in p.call_names)}
    ]
    # Step 4
    if len(by_speaker) == 1 and (not mention or by_speaker[0] in by_mention):
        return by_speaker[0]
    if not speaker and len(by_mention) == 1:
        return by_mention[0]
    return None


def due_date(due: DueExpression | None, held_on: datetime.date) -> datetime.date | None:
    """05 §5.3 期限の計算 from the meeting date D. None when the expression gives no date."""
    if due is None:
        return None
    match due.type:
        case "days_after":
            assert due.days is not None
            return held_on + datetime.timedelta(days=due.days)
        case "weekday":
            # The week containing D runs Monday to Sunday.
            assert due.week_offset is not None and due.weekday is not None
            monday = held_on - datetime.timedelta(days=held_on.weekday())
            day = monday + datetime.timedelta(
                days=7 * due.week_offset + WEEKDAYS.index(due.weekday)
            )
            return day if day >= held_on else None
        case "month_end":
            assert due.month_offset is not None
            year, month = divmod(held_on.year * 12 + held_on.month - 1 + due.month_offset, 12)
            month += 1
            return datetime.date(year, month, calendar.monthrange(year, month)[1])
        case "date":
            assert due.month is not None and due.day is not None
            for year in (held_on.year, held_on.year + 1):
                try:
                    day = datetime.date(year, due.month, due.day)
                except ValueError:
                    return None  # no such date
                if day >= held_on:
                    return day
            return None
        case "ambiguous":
            return None
