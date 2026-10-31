"""FN-02 初期アカウントの登録 (06 §1, F-02).

Reads ONEOFF_INPUT ({"users": [{name, email, isPm, isAdmin, callNames, temporaryPassword}]}),
checks it, and writes T-01 (must_change_password = true) and T-02 in one transaction: one error
and nothing is written. Temporary passwords are stored only as hashes and never logged.

    python -m app.oneoff.initial_users     # ONEOFF_INPUT from the environment (SSM, 06 §4)
"""

import logging
import os
import sys

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_engine
from app.log import configure_logging
from app.models import User, UserCallName
from app.oneoff.inputs import InitialUsersInput
from app.security.passwords import hash_password

logger = logging.getLogger(__name__)


class OneOffError(Exception):
    """A problem with the input or the current data. The message carries no input values."""


def ensure_emails_free(session: Session, emails: list[str]) -> None:
    taken = session.scalars(select(User.email).where(User.email.in_(emails))).all()
    if taken:
        raise OneOffError(f"{len(taken)} e-mail address(es) are already registered")


def create_user(
    session: Session,
    *,
    name: str,
    email: str,
    is_pm: bool,
    is_admin: bool,
    call_names: list[str],
    temporary_password: str,
) -> None:
    user = User(
        name=name,
        email=email,
        password_hash=hash_password(temporary_password),
        must_change_password=True,
        is_pm=is_pm,
        is_admin=is_admin,
    )
    session.add(user)
    session.flush()
    session.add_all(UserCallName(user_id=user.id, call_name=name) for name in call_names)


def register_initial_users(session: Session, data: InitialUsersInput) -> None:
    ensure_emails_free(session, [user.email for user in data.users])
    for user in data.users:
        create_user(
            session,
            name=user.name,
            email=user.email,
            is_pm=user.is_pm,
            is_admin=user.is_admin,
            call_names=user.call_names,
            temporary_password=user.temporary_password,
        )


def run_initial_users(raw_input: str, session: Session) -> int:
    try:
        data = InitialUsersInput.model_validate_json(raw_input)
        register_initial_users(session, data)
        session.commit()
    except ValidationError as exc:
        session.rollback()
        problems = "; ".join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors())
        logger.error("FN-02 input rejected, nothing written: %s", problems)
        return 1
    except OneOffError as exc:
        session.rollback()
        logger.error("FN-02 rejected, nothing written: %s", exc)
        return 1
    logger.info("FN-02 registered %d users", len(data.users))
    return 0


def main() -> int:
    configure_logging("INFO")
    raw_input = os.environ.get("ONEOFF_INPUT", "")
    if not raw_input:
        logger.error("ONEOFF_INPUT is not set")
        return 2
    with Session(get_engine()) as session:
        return run_initial_users(raw_input, session)


if __name__ == "__main__":
    sys.exit(main())
