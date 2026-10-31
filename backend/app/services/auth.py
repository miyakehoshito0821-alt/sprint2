"""F-01 ログイン・ログアウトとログイン状態の判定.

05 §0.2, API-01, API-02, JOB-01; 04 T-01, T-03.
"""

import datetime
import logging
import uuid

from sqlalchemy import delete, or_, select, update
from sqlalchemy.orm import Session

from app.api.errors import ApiError
from app.models import AuthSession, User
from app.security.passwords import hash_password, spend_verify_time, verify_password
from app.security.tokens import InvalidToken, TokenClaims, read_token

logger = logging.getLogger(__name__)

# R-01-2: the fifth failure in a row locks the account for 15 minutes.
MAX_FAILED_LOGINS = 5
LOCK_DURATION = datetime.timedelta(minutes=15)
# R-01-3: a login state ends after 7 days without an operation.
IDLE_LIMIT = datetime.timedelta(days=7)


def is_locked(user: User, now: datetime.datetime) -> bool:
    return user.locked_until is not None and user.locked_until > now


def record_failed_login(user: User, now: datetime.datetime) -> None:
    """TC-U-03: count the failure; the fifth locks until now + 15 min and resets the count."""
    user.failed_login_count += 1
    if user.failed_login_count >= MAX_FAILED_LOGINS:
        user.locked_until = now + LOCK_DURATION
        user.failed_login_count = 0
    user.updated_at = now


def record_successful_login(user: User, now: datetime.datetime) -> None:
    if user.failed_login_count != 0 or user.locked_until is not None:
        user.failed_login_count = 0
        user.locked_until = None
        user.updated_at = now


def is_session_valid(auth_session: AuthSession, user: User, now: datetime.datetime) -> bool:
    """TC-U-04: 05 §0.2 conditions (2) and (3)."""
    return (
        auth_session.revoked_at is None
        and auth_session.last_activity_at >= now - IDLE_LIMIT
        and user.is_active
    )


def masked_email(email: str) -> str:
    """05 §0.9: the first character of the local part, then ***@ and the domain."""
    local, _, domain = email.partition("@")
    return f"{local[:1]}***@{domain}"


def _login_failed(user: str, code: str = "E-LOGIN-FAILED") -> ApiError:
    logger.warning("login failed", extra={"user": user, "operation": "login", "code": code})
    if code == "E-LOGIN-LOCKED":
        return ApiError(429, code, "the account is locked")
    return ApiError(401, code, "e-mail address or password is incorrect")


def login(
    session: Session, email: str, password: str, now: datetime.datetime
) -> tuple[User, AuthSession]:
    """API-01 steps 2–7. Failures are committed before the error is raised."""
    email = email.lower()
    user = session.scalars(select(User).where(User.email == email)).one_or_none()
    if user is None:
        spend_verify_time(password)
        raise _login_failed(masked_email(email))
    if is_locked(user, now):
        raise _login_failed(str(user.id), "E-LOGIN-LOCKED")
    if not verify_password(password, user.password_hash):
        record_failed_login(user, now)
        session.commit()
        raise _login_failed(str(user.id))
    if not user.is_active:
        # R-01-4: the same answer as a wrong password; the count does not change.
        raise _login_failed(str(user.id))
    record_successful_login(user, now)
    auth_session = AuthSession(user_id=user.id, last_activity_at=now)
    session.add(auth_session)
    session.commit()
    return user, auth_session


def delete_ended_sessions(session: Session, now: datetime.datetime) -> None:
    """JOB-01: remove revoked rows and rows idle for more than 7 days. Runs in its own
    transaction; a failure is logged and left to the next login (05 §4)."""
    try:
        session.execute(
            delete(AuthSession).where(
                or_(
                    AuthSession.revoked_at.is_not(None),
                    AuthSession.last_activity_at < now - IDLE_LIMIT,
                )
            )
        )
        session.commit()
    except Exception:
        session.rollback()
        logger.exception("JOB-01 failed", extra={"operation": "login"})


def authenticate(
    session: Session, token: str | None, now: datetime.datetime
) -> tuple[User, TokenClaims]:
    """05 §0.2: check the login state and slide it. Raises E-UNAUTHORIZED."""
    unauthorized = ApiError(401, "E-UNAUTHORIZED", "not logged in")
    if token is None:
        raise unauthorized
    try:
        claims = read_token(token, now)
    except InvalidToken:
        raise unauthorized from None
    auth_session = session.get(AuthSession, claims.sid)
    if auth_session is None or auth_session.user_id != claims.sub:
        raise unauthorized
    user = session.get(User, claims.sub)
    if user is None or not is_session_valid(auth_session, user, now):
        raise unauthorized
    auth_session.last_activity_at = now
    session.commit()
    return user, claims


def logout(session: Session, token: str | None, now: datetime.datetime) -> None:
    """API-02: only the signature is checked; anything else ends quietly."""
    if token is None:
        return
    try:
        claims = read_token(token, None)
    except InvalidToken:
        return
    session.execute(
        update(AuthSession)
        .where(AuthSession.id == claims.sid, AuthSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    session.commit()


def claims_for(auth_session: AuthSession) -> TokenClaims:
    return TokenClaims(sid=auth_session.id, sub=auth_session.user_id)


def _invalid(field: str, rule: str) -> ApiError:
    return ApiError(
        400, "E-VALIDATION", "request validation failed", [{"field": field, "rule": rule}]
    )


def change_password(
    session: Session,
    user: User,
    session_id: uuid.UUID,
    current_password: str,
    new_password: str,
    now: datetime.datetime,
) -> None:
    """API-04 steps 3–6 (the lengths of step 2 are checked by the request model)."""
    if not verify_password(current_password, user.password_hash):
        raise _invalid("currentPassword", "mismatch")  # R-03-2
    if user.must_change_password and verify_password(new_password, user.password_hash):
        raise _invalid("newPassword", "same_as_temporary")  # R-03-4
    user.password_hash = hash_password(new_password)
    user.must_change_password = False
    user.updated_at = now
    # Q6: every other login of the user ends; this one stays
    session.execute(
        update(AuthSession)
        .where(
            AuthSession.user_id == user.id,
            AuthSession.id != session_id,
            AuthSession.revoked_at.is_(None),
        )
        .values(revoked_at=now)
    )
    session.commit()
