"""F-17 利用者管理, the Scope 1 part: the list for administrators and switching a user active or
inactive (05 API-28, API-32; 04 T-01). Nothing about meetings' contents is read (05 §0.3)."""

import datetime
import uuid
from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.errors import ApiError
from app.models import User
from app.services.meetings import JA


def list_users(session: Session) -> Sequence[User]:
    """API-32 step 2: everyone, inactive included, by name then id."""
    return session.scalars(select(User).order_by(User.name.collate(JA), User.id)).all()


def leaves_no_admin(target: User, active: bool, active_admin_ids: set[uuid.UUID]) -> bool:
    """R-17-4 (TC-U-02): switching `target` to `active` would leave no active system
    administrator."""
    if active or not (target.is_admin and target.is_active):
        return False
    return active_admin_ids <= {target.id}


def set_active(session: Session, user_id: uuid.UUID, active: bool, now: datetime.datetime) -> User:
    """API-28 steps 2–5 (the caller has checked the role). The user's ToDo items stay theirs
    (R-00-4); from now on their login state is refused by 05 §0.2 (AC-17-8)."""
    # Step 2: the active administrators are locked, so two requests cannot each leave the other
    # as the last one (Q11).
    admins = set(
        session.scalars(select(User.id).where(User.is_admin, User.is_active).with_for_update())
    )
    target = session.get(User, user_id)
    if target is None:
        raise ApiError(404, "E-NOT-FOUND", "no such user")
    if target.is_active == active:
        return target  # Step 3 (Q27)
    if leaves_no_admin(target, active, admins):
        details = [{"field": "active", "rule": "last_admin"}]
        raise ApiError(409, "E-LAST-ADMIN", "no active system administrator would be left", details)
    target.is_active = active
    target.updated_at = now
    session.commit()
    return target
