"""T-01 users, T-02 user_call_names, T-03 auth_sessions, T-04 system_settings (04 §3)."""

import datetime
import uuid

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, CreatedAt, UuidPk


class User(Base):
    """T-01"""

    __tablename__ = "users"
    __table_args__ = (
        UniqueConstraint("email"),
        CheckConstraint("char_length(btrim(name)) BETWEEN 1 AND 100", name="name_length"),
        CheckConstraint("email = lower(email)", name="email_lowercase"),
        CheckConstraint("char_length(email) BETWEEN 3 AND 254", name="email_length"),
        CheckConstraint("failed_login_count >= 0", name="failed_login_count_nonnegative"),
    )

    id: Mapped[UuidPk]
    name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(254))
    password_hash: Mapped[str] = mapped_column(Text)
    must_change_password: Mapped[bool] = mapped_column(server_default=text("true"))
    is_pm: Mapped[bool] = mapped_column(server_default=text("false"))
    is_admin: Mapped[bool] = mapped_column(server_default=text("false"))
    is_active: Mapped[bool] = mapped_column(server_default=text("true"))
    failed_login_count: Mapped[int] = mapped_column(server_default=text("0"))
    locked_until: Mapped[datetime.datetime | None]
    created_at: Mapped[CreatedAt]
    updated_at: Mapped[CreatedAt]


class UserCallName(Base):
    """T-02"""

    __tablename__ = "user_call_names"
    __table_args__ = (
        UniqueConstraint("user_id", "call_name", name="uq_user_call_names_user_name"),
        CheckConstraint("char_length(btrim(call_name)) BETWEEN 1 AND 50", name="call_name_length"),
    )

    id: Mapped[UuidPk]
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    call_name: Mapped[str] = mapped_column(String(50))
    created_at: Mapped[CreatedAt]


class AuthSession(Base):
    """T-03"""

    __tablename__ = "auth_sessions"

    id: Mapped[UuidPk]
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    last_activity_at: Mapped[CreatedAt]
    revoked_at: Mapped[datetime.datetime | None]
    created_at: Mapped[CreatedAt]


class SystemSettings(Base):
    """T-04: always exactly one row (id = 1)."""

    __tablename__ = "system_settings"
    __table_args__ = (CheckConstraint("id = 1", name="single_row"),)

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, server_default=text("1"))
    ai_extraction_enabled: Mapped[bool] = mapped_column(server_default=text("false"))
    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT")
    )
    updated_at: Mapped[CreatedAt]
