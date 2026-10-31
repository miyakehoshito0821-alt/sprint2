"""FN-03 パスワード再設定・利用者の追加 (06 §1, 02 §6 #14 / 06 §11).

ONEOFF_INPUT: {"action": "reset" | "add", "email", "name" (add), "callNames" (add, optional),
"temporaryPassword"}.
- reset: the same writes as API-30 steps 4–5 (new hash, must_change_password = true, the login lock
  cleared, every T-03 row of the user revoked). An inactive user is refused (R-23-3).
- add: the same writes as API-27 (T-01 as a member, T-02).
The temporary password is the one in the input; it is stored only as a hash and never logged.

    python -m app.oneoff.user_admin        # ONEOFF_INPUT from the environment (SSM, 06 §4)
"""

import logging
import os
import sys

from pydantic import ValidationError
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.clock import Clock, system_clock
from app.db import get_engine
from app.log import configure_logging
from app.models import AuthSession, User
from app.oneoff.initial_users import OneOffError, create_user, ensure_emails_free
from app.oneoff.inputs import UserAdminInput
from app.security.passwords import hash_password

logger = logging.getLogger(__name__)


def reset_password(session: Session, data: UserAdminInput, clock: Clock) -> None:
    user = session.scalars(select(User).where(User.email == data.email)).one_or_none()
    if user is None:
        raise OneOffError("no such user")
    if not user.is_active:
        raise OneOffError("the user is inactive (R-23-3)")
    now = clock()
    user.password_hash = hash_password(data.temporary_password)
    user.must_change_password = True
    user.failed_login_count = 0
    user.locked_until = None
    user.updated_at = now
    session.execute(
        update(AuthSession)
        .where(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )


def add_user(session: Session, data: UserAdminInput) -> None:
    assert data.name is not None  # guaranteed by UserAdminInput for "add"
    ensure_emails_free(session, [data.email])
    create_user(
        session,
        name=data.name,
        email=data.email,
        is_pm=False,
        is_admin=False,
        call_names=data.call_names,
        temporary_password=data.temporary_password,
    )


def run_user_admin(raw_input: str, session: Session, clock: Clock) -> int:
    try:
        data = UserAdminInput.model_validate_json(raw_input)
        if data.action == "reset":
            reset_password(session, data, clock)
        else:
            add_user(session, data)
        session.commit()
    except ValidationError as exc:
        session.rollback()
        problems = "; ".join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors())
        logger.error("FN-03 input rejected, nothing written: %s", problems)
        return 1
    except OneOffError as exc:
        session.rollback()
        logger.error("FN-03 rejected, nothing written: %s", exc)
        return 1
    logger.info("FN-03 %s done", data.action)
    return 0


def main() -> int:
    configure_logging("INFO")
    raw_input = os.environ.get("ONEOFF_INPUT", "")
    if not raw_input:
        logger.error("ONEOFF_INPUT is not set")
        return 2
    with Session(get_engine()) as session:
        return run_user_admin(raw_input, session, system_clock)


if __name__ == "__main__":
    sys.exit(main())
