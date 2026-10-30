"""T-01〜T-04 after `alembic upgrade head` (04 §3, §5; 07 §3 TC-U-01, TC-U-05)."""

import pytest
from sqlalchemy import Connection, inspect, text
from sqlalchemy.exc import IntegrityError

INSERT_USER = text(
    "INSERT INTO users (name, email, password_hash) VALUES (:name, :email, 'not-a-real-hash')"
)


def test_tables_exist(db: Connection) -> None:
    tables = set(inspect(db).get_table_names())
    assert {"users", "user_call_names", "auth_sessions", "system_settings"} <= tables


def test_system_settings_has_the_initial_row(db: Connection) -> None:
    # 04 §5, AC-08-1: AI extraction starts disabled.
    rows = db.execute(text("SELECT id, ai_extraction_enabled, updated_by FROM system_settings"))
    assert rows.all() == [(1, False, None)]


def test_system_settings_rejects_a_second_row(db: Connection) -> None:
    # TC-U-05
    with pytest.raises(IntegrityError), db.begin_nested():
        db.execute(text("INSERT INTO system_settings (id) VALUES (2)"))


def test_users_rejects_uppercase_email(db: Connection) -> None:
    # TC-U-01
    with pytest.raises(IntegrityError), db.begin_nested():
        db.execute(INSERT_USER, {"name": "田中 大輔", "email": "Tanaka@example.com"})


def test_users_rejects_duplicate_email(db: Connection) -> None:
    # TC-U-01
    db.execute(INSERT_USER, {"name": "田中 大輔", "email": "tanaka@example.com"})
    with pytest.raises(IntegrityError), db.begin_nested():
        db.execute(INSERT_USER, {"name": "田中 太郎", "email": "tanaka@example.com"})


def test_users_defaults(db: Connection) -> None:
    db.execute(INSERT_USER, {"name": "佐藤 健太", "email": "sato@example.com"})
    user = db.execute(
        text(
            "SELECT must_change_password, is_pm, is_admin, is_active, failed_login_count,"
            " locked_until, uuid_extract_version(id) FROM users WHERE email = 'sato@example.com'"
        )
    ).one()
    assert tuple(user) == (True, False, False, True, 0, None, 7)


def test_users_rejects_blank_name(db: Connection) -> None:
    with pytest.raises(IntegrityError), db.begin_nested():
        db.execute(INSERT_USER, {"name": "   ", "email": "blank@example.com"})


def test_call_names_unique_per_user(db: Connection) -> None:
    db.execute(INSERT_USER, {"name": "山本 直樹", "email": "yamamoto@example.com"})
    user_id = db.execute(text("SELECT id FROM users WHERE email = 'yamamoto@example.com'")).scalar()
    insert = text("INSERT INTO user_call_names (user_id, call_name) VALUES (:u, :c)")
    db.execute(insert, {"u": user_id, "c": "ヤマちゃん"})
    with pytest.raises(IntegrityError), db.begin_nested():
        db.execute(insert, {"u": user_id, "c": "ヤマちゃん"})


def test_auth_sessions_defaults(db: Connection) -> None:
    db.execute(INSERT_USER, {"name": "鈴木 一郎", "email": "suzuki@example.com"})
    user_id = db.execute(text("SELECT id FROM users WHERE email = 'suzuki@example.com'")).scalar()
    db.execute(text("INSERT INTO auth_sessions (user_id) VALUES (:u)"), {"u": user_id})
    revoked = db.execute(
        text("SELECT revoked_at FROM auth_sessions WHERE user_id = :u"), {"u": user_id}
    )
    assert revoked.scalar_one() is None
