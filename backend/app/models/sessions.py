"""T-07 sessions, T-08 session_participants, T-09 candidates, T-10 items, T-11
excluded_candidates (04 §3). T-09 is Scope 2: the candidates of a draft session (F-19).
"""

import datetime
import uuid

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, CreatedAt, UuidPk


class MeetingSession(Base):
    """T-07: one 開催回, created as a draft (API-14, Scope 2) or already confirmed (API-20). The id
    is the UUID v4 the screen sent (05 §0.8), so uuidv7() is only the default for other writers."""

    __tablename__ = "sessions"
    __table_args__ = (
        # The target of T-10's composite foreign key (04 Q26).
        UniqueConstraint("id", "meeting_id", name="uq_sessions_id_meeting"),
        CheckConstraint("status IN ('draft', 'confirmed')", name="status"),
        CheckConstraint("char_length(raw_text) BETWEEN 1 AND 50000", name="raw_text_length"),
        CheckConstraint(
            "(status = 'draft' AND confirmed_by IS NULL AND confirmed_at IS NULL)"
            " OR (status = 'confirmed' AND confirmed_by IS NOT NULL AND confirmed_at IS NOT NULL)",
            name="confirmation",
        ),
        # 04 §4: a meeting's sessions in their order (held_on, created_at, id) — R-15-2.
        Index("ix_sessions_meeting_order", "meeting_id", "held_on", "created_at", "id"),
    )

    id: Mapped[UuidPk]
    meeting_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("meetings.id", ondelete="RESTRICT"))
    held_on: Mapped[datetime.date]
    status: Mapped[str] = mapped_column(Text)
    raw_text: Mapped[str] = mapped_column(Text)
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    created_at: Mapped[CreatedAt]
    updated_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    updated_at: Mapped[CreatedAt]
    confirmed_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT")
    )
    confirmed_at: Mapped[datetime.datetime | None]


class SessionParticipant(Base):
    """T-08: the user attended the session. Kept when they later leave the meeting (04 Q17)."""

    __tablename__ = "session_participants"

    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), primary_key=True
    )
    created_at: Mapped[CreatedAt]


class Candidate(Base):
    """T-09: one candidate of a draft session (F-19). Saved whole by API-18, moved to T-10 / T-11
    and deleted when the draft is confirmed (API-33), deleted with the draft (API-19, CASCADE)."""

    __tablename__ = "candidates"
    __table_args__ = (
        UniqueConstraint("session_id", "position", name="uq_candidates_session_position"),
        CheckConstraint("kind IN ('decision', 'todo', 'open')", name="kind"),
        CheckConstraint("char_length(content) <= 2000", name="content_length"),
        CheckConstraint("source IN ('ai', 'manual')", name="source"),
        CheckConstraint("position >= 0", name="position_nonnegative"),
        # Assignee, due date and the AI marks belong to a ToDo only (S-08.E-23〜E-27).
        CheckConstraint(
            "kind = 'todo' OR (assignee_id IS NULL AND due_on IS NULL"
            " AND ai_assignee_unconfirmed = false AND ai_due_unconfirmed = false)",
            name="todo_only",
        ),
        CheckConstraint(
            "ai_assignee_unconfirmed = false OR assignee_id IS NOT NULL", name="ai_assignee"
        ),
        CheckConstraint("ai_due_unconfirmed = false OR due_on IS NOT NULL", name="ai_due"),
        CheckConstraint("(excluded_by IS NULL) = (excluded_at IS NULL)", name="excluded"),
    )

    id: Mapped[UuidPk]
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(Text)
    content: Mapped[str] = mapped_column(String(2000), server_default=text("''"))
    assignee_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT")
    )
    due_on: Mapped[datetime.date | None]
    ai_assignee_unconfirmed: Mapped[bool] = mapped_column(server_default=text("false"))
    ai_due_unconfirmed: Mapped[bool] = mapped_column(server_default=text("false"))
    source: Mapped[str] = mapped_column(Text)
    excluded_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT")
    )
    excluded_at: Mapped[datetime.datetime | None]
    position: Mapped[int]
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[CreatedAt]


class Item(Base):
    """T-10: a confirmed decision, ToDo or open item. A ToDo stays the same row however many
    sessions it is carried over (R-15-3)."""

    __tablename__ = "items"
    __table_args__ = (
        # The item's meeting is the meeting of the session that first confirmed it (R-15-3, Q26).
        ForeignKeyConstraint(
            ["session_id", "meeting_id"],
            ["sessions.id", "sessions.meeting_id"],
            name="fk_items_session_meeting",
            ondelete="RESTRICT",
        ),
        UniqueConstraint("session_id", "position", name="uq_items_session_position"),
        CheckConstraint("kind IN ('decision', 'todo', 'open')", name="kind"),
        CheckConstraint("char_length(btrim(content)) BETWEEN 1 AND 2000", name="content_length"),
        CheckConstraint("progress IN ('todo', 'doing', 'done')", name="progress"),
        CheckConstraint("carryover_count >= 0", name="carryover_count_nonnegative"),
        CheckConstraint("position >= 0", name="position_nonnegative"),
        CheckConstraint(
            "(kind = 'todo' AND assignee_id IS NOT NULL AND progress IS NOT NULL"
            " AND resolved IS NULL)"
            " OR (kind = 'open' AND resolved IS NOT NULL AND assignee_id IS NULL"
            " AND due_on IS NULL AND progress IS NULL AND carryover_count = 0)"
            " OR (kind = 'decision' AND assignee_id IS NULL AND due_on IS NULL"
            " AND progress IS NULL AND resolved IS NULL AND carryover_count = 0)",
            name="kind_fields",
        ),
        # 04 §4: a meeting's ToDo / open items (API-06, API-09, the carry-over, API-22).
        Index("ix_items_meeting_id_kind", "meeting_id", "kind"),
        # 04 §4: the open ToDo items a user is assigned (API-24).
        Index(
            "ix_items_open_todo_assignee",
            "assignee_id",
            postgresql_where=text("kind = 'todo' AND progress <> 'done'"),
        ),
    )

    id: Mapped[UuidPk]
    meeting_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("meetings.id", ondelete="RESTRICT"))
    session_id: Mapped[uuid.UUID]
    kind: Mapped[str] = mapped_column(Text)
    content: Mapped[str] = mapped_column(String(2000))
    assignee_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT")
    )
    due_on: Mapped[datetime.date | None]
    progress: Mapped[str | None] = mapped_column(Text)
    resolved: Mapped[bool | None]
    carryover_count: Mapped[int] = mapped_column(server_default=text("0"))
    position: Mapped[int]
    created_at: Mapped[CreatedAt]
    updated_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    updated_at: Mapped[CreatedAt]


class ExcludedCandidate(Base):
    """T-11: a candidate that was 「不要として外す」 when its session was confirmed (R-10-4)."""

    __tablename__ = "excluded_candidates"
    __table_args__ = (
        CheckConstraint("kind IN ('decision', 'todo', 'open')", name="kind"),
        CheckConstraint("char_length(content) <= 2000", name="content_length"),
        # 04 §4: a session's excluded candidates (API-21).
        Index("ix_excluded_candidates_session_id", "session_id"),
    )

    id: Mapped[UuidPk]
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="RESTRICT"))
    kind: Mapped[str] = mapped_column(Text)
    content: Mapped[str] = mapped_column(String(2000))
    excluded_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    excluded_at: Mapped[datetime.datetime]
    created_at: Mapped[CreatedAt]
