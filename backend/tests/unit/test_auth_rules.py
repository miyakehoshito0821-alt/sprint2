"""Login lock and login-state rules (07 TC-U-03, TC-U-04), the session JWT, the masked address,
and the last active administrator (TC-U-02)."""

import datetime
import uuid

import pytest

from app.models import AuthSession, User
from app.security.tokens import InvalidToken, TokenClaims, issue_token, read_token
from app.services.admin_users import leaves_no_admin
from app.services.auth import (
    is_locked,
    is_session_valid,
    masked_email,
    record_failed_login,
    record_successful_login,
)

NOW = datetime.datetime(2026, 10, 19, 1, 0, tzinfo=datetime.UTC)


def user(**values: object) -> User:
    defaults: dict[str, object] = {"failed_login_count": 0, "locked_until": None, "is_active": True}
    return User(**(defaults | values))


def test_fifth_failure_locks_for_15_minutes_and_resets_the_count() -> None:
    # TC-U-03
    u = user(failed_login_count=3)
    record_failed_login(u, NOW)
    assert (u.failed_login_count, u.locked_until) == (4, None)

    record_failed_login(u, NOW)
    assert u.failed_login_count == 0
    assert u.locked_until == NOW + datetime.timedelta(minutes=15)
    assert is_locked(u, NOW + datetime.timedelta(minutes=15) - datetime.timedelta(seconds=1))
    assert not is_locked(u, NOW + datetime.timedelta(minutes=15))


def test_success_clears_the_count_and_the_lock() -> None:
    # TC-U-03
    u = user(failed_login_count=2, locked_until=NOW - datetime.timedelta(seconds=1))
    record_successful_login(u, NOW)
    assert (u.failed_login_count, u.locked_until) == (0, None)


@pytest.mark.parametrize(
    ("revoked", "idle", "active", "valid"),
    [
        (False, datetime.timedelta(days=7), True, True),
        (True, datetime.timedelta(0), True, False),
        (False, datetime.timedelta(days=7, seconds=1), True, False),
        (False, datetime.timedelta(0), False, False),
    ],
)
def test_login_state_validity(
    revoked: bool, idle: datetime.timedelta, active: bool, valid: bool
) -> None:
    # TC-U-04: revoked, idle for more than 7 days, or an inactive user → invalid
    auth_session = AuthSession(last_activity_at=NOW - idle, revoked_at=NOW if revoked else None)
    assert is_session_valid(auth_session, user(is_active=active), NOW) is valid


def test_token_round_trip_and_expiry() -> None:
    claims = TokenClaims(sid=uuid.uuid4(), sub=uuid.uuid4())
    token = issue_token(claims, NOW)

    assert read_token(token, NOW + datetime.timedelta(days=7, seconds=-1)) == claims
    with pytest.raises(InvalidToken):
        read_token(token, NOW + datetime.timedelta(days=7))
    # API-02 checks only the signature
    assert read_token(token, None) == claims


def test_tampered_or_malformed_token_is_rejected() -> None:
    header, _, signature = issue_token(TokenClaims(uuid.uuid4(), uuid.uuid4()), NOW).split(".")
    _, other_payload, _ = issue_token(TokenClaims(uuid.uuid4(), uuid.uuid4()), NOW).split(".")
    with pytest.raises(InvalidToken):
        read_token(f"{header}.{other_payload}.{signature}", NOW)
    with pytest.raises(InvalidToken):
        read_token("not-a-token", NOW)


def test_masked_email() -> None:
    # 05 §0.9
    assert masked_email("tanaka@example.com") == "t***@example.com"


def admin_user(user_id: uuid.UUID, **values: object) -> User:
    defaults: dict[str, object] = {"id": user_id, "is_admin": True, "is_active": True}
    return User(**(defaults | values))


A1, A2 = uuid.uuid4(), uuid.uuid4()


@pytest.mark.parametrize(
    ("target", "active", "admins", "expected"),
    [
        (admin_user(A1), False, {A1}, True),  # the only active administrator
        (admin_user(A1), False, {A1, A2}, False),  # another one stays
        (admin_user(A1), True, {A1}, False),  # switching on never leaves none
        (admin_user(A1, is_admin=False), False, {A2}, False),  # not an administrator
        (admin_user(A1, is_active=False), False, {A2}, False),  # already inactive
    ],
)
def test_last_active_administrator_cannot_be_switched_off(
    target: User, active: bool, admins: set[uuid.UUID], expected: bool
) -> None:
    # TC-U-02 (R-17-4)
    assert leaves_no_admin(target, active, admins) is expected
