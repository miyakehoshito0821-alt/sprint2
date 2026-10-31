"""The current time, injectable so tests can fix it (07 §0.3).

Application code never reads the time directly: routers take `Clock` through the `get_clock`
dependency and pass it on, and tests override `get_clock` with `fixed_clock(...)`.
"""

import datetime
from collections.abc import Callable

Clock = Callable[[], datetime.datetime]

# 「今日」 is the date in Asia/Tokyo (05 §0.1, 04 Q18). Japan has no daylight saving time, so a
# fixed UTC+9 offset gives the same date as the zoneinfo database without depending on tzdata.
TOKYO = datetime.timezone(datetime.timedelta(hours=9), "Asia/Tokyo")


def system_clock() -> datetime.datetime:
    return datetime.datetime.now(datetime.UTC)


def fixed_clock(instant: datetime.datetime) -> Clock:
    return lambda: instant


def get_clock() -> Clock:
    """FastAPI dependency."""
    return system_clock


def today_in_tokyo(now: datetime.datetime) -> datetime.date:
    return now.astimezone(TOKYO).date()
