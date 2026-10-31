"""T-05 meetings, T-06 meeting_participants (04 §3)."""

import datetime
import uuid

from sqlalchemy import CheckConstraint, ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, CreatedAt, UuidPk


class Meeting(Base):
    """T-05. Names may repeat (Q16). ended_at / ended_by are set together by API-10 (Scope 2)."""

    __tablename__ = "meetings"
    __table_args__ = (
        CheckConstraint("char_length(btrim(name)) BETWEEN 1 AND 100", name="name_length"),
        CheckConstraint("(ended_at IS NULL) = (ended_by IS NULL)", name="ended_pair"),
    )

    id: Mapped[UuidPk]
    name: Mapped[str] = mapped_column(String(100))
    ended_at: Mapped[datetime.datetime | None]
    ended_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[CreatedAt]


class MeetingParticipant(Base):
    """T-06: a row means the user takes part in the meeting. Removing a participant deletes it."""

    __tablename__ = "meeting_participants"
    __table_args__ = (
        # 04 §4: the meetings a user takes part in (the primary key starts with meeting_id)
        Index("ix_meeting_participants_user_id", "user_id"),
    )

    meeting_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("meetings.id", ondelete="RESTRICT"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), primary_key=True
    )
    created_at: Mapped[CreatedAt]
