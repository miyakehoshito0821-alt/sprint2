"""F-21 過去の検索 and F-25's period and meeting filters (05 API-26; 04 T-05, T-06, T-07, T-10)."""

import datetime
import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Item, Meeting, MeetingParticipant, MeetingSession, User

# 05 API-26 step 4 (Q17): at most 200 results; one more is read to tell whether there were more.
LIMIT = 200


@dataclass(frozen=True)
class Found:
    item: Item
    meeting_name: str
    held_on: datetime.date


def escape_like(text: str) -> str:
    """05 API-26 step 3: `%`, `_` and `\\` in the keyword are matched as themselves."""
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def search(
    session: Session,
    user: User,
    q: str,
    meeting_id: uuid.UUID | None,
    held_from: datetime.date | None,
    held_to: datetime.date | None,
) -> tuple[Sequence[Found], bool]:
    """05 API-26 steps 3–4. The confirmed items (T-10 holds no draft, R-21-2) of the meetings the
    user takes part in (R-21-1), by content only: the raw text is not searched. Newest session
    first (held_on, then created_at and id), then by position. Returns the results and whether
    there were more than LIMIT."""
    query = (
        select(Item, Meeting.name, MeetingSession.held_on)
        .join(MeetingSession, MeetingSession.id == Item.session_id)
        .join(Meeting, Meeting.id == Item.meeting_id)
        .join(
            MeetingParticipant,
            (MeetingParticipant.meeting_id == Item.meeting_id)
            & (MeetingParticipant.user_id == user.id),
        )
        .order_by(
            MeetingSession.held_on.desc(),
            MeetingSession.created_at.desc(),
            MeetingSession.id.desc(),
            Item.position,
        )
        .limit(LIMIT + 1)
    )
    if q:
        query = query.where(Item.content.ilike(f"%{escape_like(q)}%", escape="\\"))
    if meeting_id is not None:
        query = query.where(Item.meeting_id == meeting_id)
    if held_from is not None:
        query = query.where(MeetingSession.held_on >= held_from)
    if held_to is not None:
        query = query.where(MeetingSession.held_on <= held_to)
    rows = [Found(item, name, held_on) for item, name, held_on in session.execute(query)]
    return rows[:LIMIT], len(rows) > LIMIT
