"""The injectable clock and 「今日」 in Asia/Tokyo (05 §0.1, 07 §0.3)."""

import datetime
import re
from pathlib import Path

from app.clock import fixed_clock, system_clock, today_in_tokyo

UTC = datetime.UTC
APP_DIR = Path(__file__).resolve().parents[2] / "app"


def test_system_clock_is_timezone_aware() -> None:
    assert system_clock().tzinfo is not None


def test_fixed_clock_returns_the_given_instant() -> None:
    instant = datetime.datetime(2026, 10, 19, 1, 0, tzinfo=UTC)
    assert fixed_clock(instant)() == instant


def test_today_is_the_tokyo_date() -> None:
    # 2026-10-19 00:00 in Tokyo is 2026-10-18 15:00 UTC.
    assert today_in_tokyo(datetime.datetime(2026, 10, 18, 14, 59, 59, tzinfo=UTC)) == (
        datetime.date(2026, 10, 18)
    )
    assert today_in_tokyo(datetime.datetime(2026, 10, 18, 15, 0, 0, tzinfo=UTC)) == (
        datetime.date(2026, 10, 19)
    )


def test_application_code_reads_the_time_only_through_the_clock() -> None:
    # 07 §0.3: tests must be able to fix "now", so nothing outside app/clock.py may read it.
    pattern = re.compile(r"\b(datetime\.now|datetime\.utcnow|date\.today|time\.time)\(")
    offenders = [
        f"{path.relative_to(APP_DIR)}:{number}"
        for path in APP_DIR.rglob("*.py")
        if path.name != "clock.py"
        for number, line in enumerate(path.read_text().splitlines(), 1)
        if pattern.search(line)
    ]
    assert offenders == []
