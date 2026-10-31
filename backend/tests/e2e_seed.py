"""Test data for the end-to-end tests (07 §0.2, §4.1): SEED-BASE (07 §0.4) plus the confirmed items
the journeys start from. Run by e2e/ before the backend starts and before each spec:

    DATABASE_NAME=minutes_todo_e2e E2E_PASSWORD=... uv run python -m tests.e2e_seed --fresh
    DATABASE_NAME=minutes_todo_e2e E2E_PASSWORD=... uv run python -m tests.e2e_seed
    DATABASE_NAME=minutes_todo_e2e E2E_PASSWORD=... uv run python -m tests.e2e_seed --volume

--fresh recreates the database and runs the migrations; without it, every table is emptied and the
data inserted again. --volume adds V9's volume for TC-N-01 (8 users, 10 meetings, 300 sessions,
3,000 items of which 1,500 ToDo). The password is the fictional one the e2e code holds (N-08);
it is given through the environment and stored only as a hash. Only a database whose name ends in
"_e2e" is ever touched.
"""

import argparse
import datetime
import os
import sys
import uuid
from typing import Any

from alembic import command
from alembic.config import Config
from sqlalchemy import Connection, create_engine, text
from sqlalchemy.orm import Session

from app.clock import today_in_tokyo
from app.config import get_settings
from app.models import User
from app.schemas.sessions import ConfirmSession
from app.security.passwords import hash_password
from app.services.confirm import confirm_session
from tests.seed import SeedBase, insert_seed_base

ALEMBIC_INI = os.path.join(os.path.dirname(__file__), "..", "alembic.ini")
TABLES = [
    "items",
    "excluded_candidates",
    "session_participants",
    "sessions",
    "meeting_participants",
    "meetings",
    "user_call_names",
    "auth_sessions",
    "users",
]


def _recreate(name: str) -> None:
    settings = get_settings()
    admin = create_engine(
        settings.model_copy(update={"database_name": "postgres"}).database_url,
        isolation_level="AUTOCOMMIT",
    )
    with admin.connect() as connection:
        connection.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
        connection.execute(text(f'CREATE DATABASE "{name}"'))
    admin.dispose()
    command.upgrade(Config(ALEMBIC_INI), "head")


def _empty(connection: Connection) -> None:
    # CASCADE also empties system_settings (its updated_by refers to users), so its single row is
    # put back as the migration made it (04 §5: AI extraction off).
    connection.execute(text(f"TRUNCATE {', '.join(TABLES)} RESTART IDENTITY CASCADE"))
    connection.execute(
        text("INSERT INTO system_settings (id, ai_extraction_enabled) VALUES (1, false)")
    )


def candidate(kind: str, content: str, **values: Any) -> dict[str, Any]:
    return {
        "id": str(uuid.uuid4()),
        "kind": kind,
        "content": content,
        "assigneeId": None,
        "dueOn": None,
        "aiAssigneeUnconfirmed": False,
        "aiDueUnconfirmed": False,
        "source": "manual",
        "excludedAt": None,
    } | values


def _confirm(
    session: Session,
    seed: SeedBase,
    by: str,
    meeting: str,
    held_on: datetime.date,
    candidates: list[dict[str, Any]],
    now: datetime.datetime,
) -> None:
    body = ConfirmSession.model_validate(
        {
            "sessionId": str(uuid.uuid4()),
            "heldOn": held_on.isoformat(),
            "participantIds": [],
            "rawText": "（E2E のテストデータ。架空の議事メモ）",
            "candidates": candidates,
        }
    )
    user = session.get_one(User, seed.users[by])
    confirm_session(session, user, seed.meetings[meeting], body, now)


def _journeys(session: Session, seed: SeedBase, now: datetime.datetime) -> None:
    """What TC-E2E-01・02・04 start from: in M1, U2 has an overdue and an open ToDo, U3 one ToDo,
    and an open item is unresolved (dates are relative to today in Asia/Tokyo)."""
    today = today_in_tokyo(now)
    u = {key: str(value) for key, value in seed.users.items()}
    _confirm(
        session,
        seed,
        "U1",
        "M1",
        today - datetime.timedelta(days=7),
        [
            candidate("decision", "リリース日は11月の第1週にする"),
            candidate(
                "todo",
                "リリースノートの下書き",
                assigneeId=u["U2"],
                dueOn=(today - datetime.timedelta(days=2)).isoformat(),
            ),
            candidate(
                "todo",
                "告知文の確認",
                assigneeId=u["U2"],
                dueOn=(today + datetime.timedelta(days=5)).isoformat(),
            ),
            candidate("todo", "問い合わせ窓口の整理", assigneeId=u["U3"]),
            candidate("open", "通知の文面をだれが決めるか"),
        ],
        now,
    )


def _volume(session: Session, seed: SeedBase, now: datetime.datetime) -> None:
    """V9 (07 TC-N-01): 10 meetings, 300 sessions of 10 items (5 ToDo each), 3,000 items."""
    connection = session.connection()
    members = list(seed.users.values())
    for n in range(4, 11):
        meeting_id = connection.execute(
            text("INSERT INTO meetings (name) VALUES (:name) RETURNING id"),
            {"name": f"計測用の会議 {n}"},
        ).scalar_one()
        seed.meetings[f"M{n}"] = meeting_id
        for member in members:
            connection.execute(
                text("INSERT INTO meeting_participants (meeting_id, user_id) VALUES (:m, :u)"),
                {"m": meeting_id, "u": member},
            )
    session.commit()
    today = today_in_tokyo(now)
    keys = list(seed.users)
    for n in range(300):
        meeting = f"M{1 + n % 10}" if n % 10 < 2 else f"M{4 + n % 7}"
        assignee = str(seed.users[keys[n % len(keys)]])
        due = (today + datetime.timedelta(days=n % 40 - 10)).isoformat()
        _confirm(
            session,
            seed,
            "U1",
            meeting,
            today - datetime.timedelta(days=300 - n),
            [
                candidate("todo", f"計測用の ToDo {n}-{k}", assigneeId=assignee, dueOn=due)
                for k in range(5)
            ]
            + [candidate("decision", f"計測用の決定 {n}-{k}") for k in range(3)]
            + [candidate("open", f"計測用の未決 {n}-{k}") for k in range(2)],
            now,
        )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--fresh", action="store_true", help="recreate and migrate the database")
    parser.add_argument("--volume", action="store_true", help="add V9's volume (TC-N-01)")
    args = parser.parse_args(argv)

    name = get_settings().database_name
    password = os.environ.get("E2E_PASSWORD", "")
    if not name.endswith("_e2e"):
        print(f"refusing to touch {name!r}: the e2e database name ends in _e2e", file=sys.stderr)
        return 2
    if len(password) < 12:
        print("E2E_PASSWORD (12 characters or more) is not set", file=sys.stderr)
        return 2
    if args.fresh:
        _recreate(name)

    engine = create_engine(get_settings().database_url)
    now = datetime.datetime.now(datetime.UTC)
    with engine.begin() as connection:
        _empty(connection)
        seed = insert_seed_base(connection)
        password_hash = hash_password(password)
        connection.execute(text("UPDATE users SET password_hash = :h"), {"h": password_hash})
    with Session(engine) as session:
        _journeys(session, seed, now)
        if args.volume:
            _volume(session, seed, now)
    engine.dispose()
    return 0


if __name__ == "__main__":
    sys.exit(main())
