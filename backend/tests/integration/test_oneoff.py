"""FN-02 / FN-03 against the database (06 §1, 07 §2.2). The passwords are fictional test values
kept only in this file (N-08).
"""

import datetime
import json
import logging
from typing import Any

import pytest
from sqlalchemy import Connection, text
from sqlalchemy.orm import Session

from app.clock import fixed_clock
from app.oneoff.initial_users import OneOffError, register_initial_users, run_initial_users
from app.oneoff.inputs import InitialUsersInput, UserAdminInput
from app.oneoff.user_admin import add_user, reset_password, run_user_admin
from app.security.passwords import verify_password
from tests.seed import SeedBase

NOW = datetime.datetime(2026, 10, 19, 1, 0, tzinfo=datetime.UTC)


@pytest.fixture
def session(db: Connection) -> Session:
    return Session(bind=db, join_transaction_mode="create_savepoint")


def roster(n: int = 8) -> dict[str, Any]:
    return {
        "users": [
            {
                "name": f"利用者 {i}",
                "email": f"user{i}@example.com",
                "isPm": i == 1,
                "isAdmin": i == 6,
                "callNames": [f"利用者{i}さん"] + (["ヤマちゃん"] if i == 5 else []),
                "temporaryPassword": f"test-only-temporary-{i:02d}",
            }
            for i in range(1, n + 1)
        ]
    }


def test_registers_the_roster(db: Connection, session: Session) -> None:
    # TC-02-01 (database part; logging in with each password is checked when API-01 lands)
    register_initial_users(session, InitialUsersInput.model_validate(roster()))
    session.flush()

    rows = db.execute(
        text("SELECT email, password_hash, must_change_password, is_pm, is_admin FROM users")
    ).all()
    assert len(rows) == 8
    assert all(row.must_change_password for row in rows)
    by_email = {row.email: row for row in rows}
    assert by_email["user1@example.com"].is_pm and by_email["user6@example.com"].is_admin
    for i in range(1, 9):
        stored = by_email[f"user{i}@example.com"].password_hash
        assert stored != f"test-only-temporary-{i:02d}"  # never plain text (N-06)
        assert verify_password(f"test-only-temporary-{i:02d}", stored)


def test_registers_call_names(db: Connection, session: Session) -> None:
    # TC-02-05 (data part): the roster's call names are stored for AI assignee matching
    register_initial_users(session, InitialUsersInput.model_validate(roster()))
    session.flush()
    names = db.execute(
        text(
            "SELECT c.call_name FROM user_call_names c JOIN users u ON u.id = c.user_id"
            " WHERE u.email = 'user5@example.com'"
        )
    ).scalars()
    assert set(names) == {"利用者5さん", "ヤマちゃん"}


def test_an_existing_email_writes_nothing(db: Connection, session: Session, seed: SeedBase) -> None:
    data = roster()
    data["users"][2]["email"] = "tanaka@example.com"  # already registered in SEED-BASE
    with pytest.raises(OneOffError, match="already registered"):
        register_initial_users(session, InitialUsersInput.model_validate(data))
    assert db.execute(text("SELECT count(*) FROM users")).scalar_one() == 8  # SEED-BASE only


def test_run_initial_users_rejects_bad_json_and_writes_nothing(db: Connection) -> None:
    session = Session(bind=db, join_transaction_mode="create_savepoint")
    data = roster()
    data["users"][1]["temporaryPassword"] = data["users"][0]["temporaryPassword"]
    assert run_initial_users(json.dumps(data), session) == 1
    assert db.execute(text("SELECT count(*) FROM users")).scalar_one() == 0


def test_logs_carry_no_password_or_email(db: Connection, caplog: pytest.LogCaptureFixture) -> None:
    session = Session(bind=db, join_transaction_mode="create_savepoint")
    with caplog.at_level(logging.DEBUG):
        assert run_initial_users(json.dumps(roster()), session) == 0
    text_logged = "\n".join(record.getMessage() + str(record.__dict__) for record in caplog.records)
    assert "test-only-temporary" not in text_logged
    assert "@example.com" not in text_logged


def test_reset_replaces_the_password_and_revokes_sessions(
    db: Connection, session: Session, seed: SeedBase
) -> None:
    user_id = seed.users["U2"]
    db.execute(
        text("UPDATE users SET failed_login_count = 3, locked_until = now() WHERE id = :u"),
        {"u": user_id},
    )
    db.execute(text("INSERT INTO auth_sessions (user_id) VALUES (:u), (:u)"), {"u": user_id})
    reset_password(
        session,
        UserAdminInput.model_validate(
            {
                "action": "reset",
                "email": "SATO.kenta@example.com",
                "temporaryPassword": "test-only-reset-01",
            }
        ),
        fixed_clock(NOW),
    )
    session.flush()

    row = db.execute(
        text(
            "SELECT password_hash, must_change_password, failed_login_count, locked_until"
            " FROM users WHERE id = :u"
        ),
        {"u": user_id},
    ).one()
    assert verify_password("test-only-reset-01", row.password_hash)
    assert row.must_change_password and row.failed_login_count == 0 and row.locked_until is None
    revoked = db.execute(
        text("SELECT revoked_at FROM auth_sessions WHERE user_id = :u"), {"u": user_id}
    ).scalars()
    assert list(revoked) == [NOW, NOW]


def test_reset_of_an_unknown_or_inactive_user_fails(
    db: Connection, session: Session, seed: SeedBase
) -> None:
    unknown = UserAdminInput.model_validate(
        {
            "action": "reset",
            "email": "nobody@example.com",
            "temporaryPassword": "test-only-reset-02",
        }
    )
    with pytest.raises(OneOffError, match="no such user"):
        reset_password(session, unknown, fixed_clock(NOW))

    db.execute(text("UPDATE users SET is_active = false WHERE id = :u"), {"u": seed.users["U4"]})
    inactive = UserAdminInput.model_validate(
        {
            "action": "reset",
            "email": "suzuki@example.com",
            "temporaryPassword": "test-only-reset-03",
        }
    )
    with pytest.raises(OneOffError, match="inactive"):  # R-23-3, like API-30
        reset_password(session, inactive, fixed_clock(NOW))


def test_add_creates_a_member_with_call_names(
    db: Connection, session: Session, seed: SeedBase
) -> None:
    add_user(
        session,
        UserAdminInput.model_validate(
            {
                "action": "add",
                "email": "New.Member@example.com",
                "name": "新井 花子",
                "callNames": ["新井さん"],
                "temporaryPassword": "test-only-add-0001",
            }
        ),
    )
    session.flush()
    row = db.execute(
        text(
            "SELECT id, must_change_password, is_pm, is_admin, is_active FROM users"
            " WHERE email = 'new.member@example.com'"
        )
    ).one()
    assert row.must_change_password and not row.is_pm and not row.is_admin and row.is_active
    names = db.execute(
        text("SELECT call_name FROM user_call_names WHERE user_id = :u"), {"u": row.id}
    ).scalars()
    assert list(names) == ["新井さん"]


def test_add_with_a_taken_email_fails(session: Session, seed: SeedBase) -> None:
    taken = UserAdminInput.model_validate(
        {
            "action": "add",
            "email": "ito@example.com",
            "name": "伊藤 翔",
            "temporaryPassword": "test-only-add-0002",
        }
    )
    with pytest.raises(OneOffError, match="already registered"):
        add_user(session, taken)


def test_run_user_admin_returns_nonzero_on_failure(db: Connection) -> None:
    session = Session(bind=db, join_transaction_mode="create_savepoint")
    missing = {
        "action": "reset",
        "email": "nobody@example.com",
        "temporaryPassword": "test-only-reset-04",
    }
    assert run_user_admin(json.dumps(missing), session, fixed_clock(NOW)) == 1
