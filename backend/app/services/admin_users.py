"""F-17 利用者管理 and F-23 パスワード再発行: the list for administrators, adding a user, switching
a user active or inactive, their roles, a new temporary password and their call names (05 API-27〜
API-32; 04 T-01, T-02, T-03). Nothing about meetings' contents is read (05 §0.3)."""

import datetime
import uuid
from collections import defaultdict
from collections.abc import Iterable, Sequence

from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.errors import ApiError
from app.models import AuthSession, User, UserCallName
from app.schemas.users import AddUser
from app.security.passwords import hash_password
from app.security.temporary_password import generate
from app.services.meetings import JA


def list_users(session: Session) -> Sequence[User]:
    """API-32 step 2: everyone, inactive included, by name then id."""
    return session.scalars(select(User).order_by(User.name.collate(JA), User.id)).all()


def call_names_of(session: Session, user_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, list[str]]:
    """API-32 step 2 (Scope 2): each user's call names (T-02) in the order they were added."""
    names: dict[uuid.UUID, list[str]] = defaultdict(list)
    rows = session.execute(
        select(UserCallName.user_id, UserCallName.call_name)
        .where(UserCallName.user_id.in_(list(user_ids)))
        .order_by(UserCallName.created_at, UserCallName.id)
    )
    for user_id, call_name in rows:
        names[user_id].append(call_name)
    return names


def _email_taken() -> ApiError:
    details = [{"field": "email", "rule": "taken"}]
    return ApiError(409, "E-EMAIL-TAKEN", "the e-mail address is taken", details)


def add_user(session: Session, body: AddUser, now: datetime.datetime) -> tuple[User, str]:
    """API-27 steps 3–4: a user with no role, active, who must change the temporary password at
    the first login (R-17-3). Returns the user and the temporary password, which is kept only as
    a hash (R-23-2)."""
    if session.scalar(select(User.id).where(User.email == body.email)) is not None:
        raise _email_taken()  # R-17-2 (the address is lower case already)
    temporary_password = generate()
    user = User(
        name=body.name,
        email=body.email,
        password_hash=hash_password(temporary_password),
        must_change_password=True,
        is_pm=False,
        is_admin=False,
        is_active=True,
        created_at=now,
        updated_at=now,
    )
    session.add(user)
    try:
        session.flush()
    except IntegrityError:
        # The same address added at the same moment by another request (T-01 UNIQUE)
        session.rollback()
        raise _email_taken() from None
    session.add_all(
        UserCallName(user_id=user.id, call_name=name, created_at=now) for name in body.call_names
    )
    session.commit()
    return user, temporary_password


def reissue_password(session: Session, user_id: uuid.UUID, now: datetime.datetime) -> str:
    """API-30 steps 2–5: a new temporary password for an active user, to be changed at the next
    login; the old password stops working and every login state of the user is revoked (R-23-1,
    Q6). Returns the password, kept only as a hash (R-23-2)."""
    target = session.get(User, user_id)
    if target is None:
        raise ApiError(404, "E-NOT-FOUND", "no such user")
    if not target.is_active:
        raise ApiError(409, "E-USER-INACTIVE", "the user is inactive")  # R-23-3
    temporary_password = generate()
    target.password_hash = hash_password(temporary_password)
    target.must_change_password = True
    target.failed_login_count = 0
    target.locked_until = None
    target.updated_at = now
    session.execute(
        update(AuthSession)
        .where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    session.commit()
    return temporary_password


def _locked_target(session: Session, user_id: uuid.UUID) -> tuple[User, set[uuid.UUID]]:
    """API-28 step 2, shared with API-29: the active administrators are locked, so two requests
    cannot each leave the other as the last one (Q11)."""
    admins = set(
        session.scalars(select(User.id).where(User.is_admin, User.is_active).with_for_update())
    )
    target = session.get(User, user_id)
    if target is None:
        raise ApiError(404, "E-NOT-FOUND", "no such user")
    return target, admins


def _last_admin(field: str) -> ApiError:
    details = [{"field": field, "rule": "last_admin"}]
    return ApiError(409, "E-LAST-ADMIN", "no active system administrator would be left", details)


def set_roles(
    session: Session, user_id: uuid.UUID, is_pm: bool, is_admin: bool, now: datetime.datetime
) -> User:
    """API-29 steps 2–5 (the caller has checked the role)."""
    target, admins = _locked_target(session, user_id)
    if (target.is_pm, target.is_admin) == (is_pm, is_admin):
        return target  # Step 3 (Q27)
    # Step 4 (R-17-4): taking the role from the only active administrator
    if not is_admin and target.is_admin and target.is_active and admins <= {target.id}:
        raise _last_admin("isAdmin")
    target.is_pm, target.is_admin = is_pm, is_admin
    target.updated_at = now
    session.commit()
    return target


def set_call_names(
    session: Session, user_id: uuid.UUID, call_names: list[str], now: datetime.datetime
) -> User:
    """API-31 steps 2–4: the list sent replaces the current one; names that stay keep their row.
    Confirmed assignees do not change: the names are used by later extractions only (AC-17-10)."""
    target = session.get(User, user_id)
    if target is None:
        raise ApiError(404, "E-NOT-FOUND", "no such user")
    current = call_names_of(session, [user_id]).get(user_id, [])
    if set(current) == set(call_names):
        return target  # Q27: the same names (their order is the order they were added)
    gone = set(current) - set(call_names)
    if gone:
        session.execute(
            delete(UserCallName).where(
                UserCallName.user_id == user_id, UserCallName.call_name.in_(gone)
            )
        )
    session.add_all(
        UserCallName(user_id=user_id, call_name=name, created_at=now)
        for name in call_names
        if name not in current
    )
    session.commit()
    return target


def leaves_no_admin(target: User, active: bool, active_admin_ids: set[uuid.UUID]) -> bool:
    """R-17-4 (TC-U-02): switching `target` to `active` would leave no active system
    administrator."""
    if active or not (target.is_admin and target.is_active):
        return False
    return active_admin_ids <= {target.id}


def set_active(session: Session, user_id: uuid.UUID, active: bool, now: datetime.datetime) -> User:
    """API-28 steps 2–5 (the caller has checked the role). The user's ToDo items stay theirs
    (R-00-4); from now on their login state is refused by 05 §0.2 (AC-17-8)."""
    target, admins = _locked_target(session, user_id)  # Step 2
    if target.is_active == active:
        return target  # Step 3 (Q27)
    if leaves_no_admin(target, active, admins):
        raise _last_admin("active")
    target.is_active = active
    target.updated_at = now
    session.commit()
    return target
