"""SEED-BASE (07 §0.4): fictional data built from docs/samples/チーム名簿.csv.

Each integration case starts from an empty database (the migrated schema plus the T-04 row) and
inserts SEED-BASE, then adds what its Given needs.

No usable password is stored here: cases that log in set their own password inside the test code
(N-08), so the seeded hash is a placeholder that can never match.
"""

import uuid
from dataclasses import dataclass, field

from sqlalchemy import Connection, text

UNUSABLE_PASSWORD_HASH = "!unusable"

# (key, name, e-mail, is_pm, is_admin, call names). The administrator is not in the roster; 07 §0.4
# gives the role to U6 for the tests.
USERS = [
    ("U1", "田中 大輔", "tanaka@example.com", True, False, ["田中さん", "大輔さん"]),
    ("U2", "佐藤 健太", "sato.kenta@example.com", False, False, ["佐藤さん", "健太くん"]),
    ("U3", "佐藤 めぐみ", "sato.megumi@example.com", False, False, ["佐藤さん", "めぐみさん"]),
    ("U4", "鈴木 一郎", "suzuki@example.com", False, False, ["鈴木さん"]),
    ("U5", "山本 直樹", "yamamoto@example.com", False, False, ["山本さん", "ヤマちゃん"]),
    ("U6", "伊藤 翔", "ito@example.com", False, True, ["伊藤さん"]),
    ("U7", "中村 美咲", "nakamura@example.com", False, False, ["中村さん"]),
    ("U8", "高橋 彩", "takahashi@example.com", False, False, ["高橋さん"]),
]


# 会議シリーズ一覧.csv: (key, name, participants). All are running (not ended).
MEETINGS = [
    ("M1", "プロダクト定例", ["U1", "U2", "U3", "U4", "U5", "U6", "U7", "U8"]),
    ("M2", "全体会", ["U1", "U2", "U3", "U4", "U5", "U6", "U7", "U8"]),
    ("M3", "通知告知打ち合わせ", ["U1", "U2", "U3", "U8"]),
]


@dataclass
class SeedBase:
    users: dict[str, uuid.UUID] = field(default_factory=dict)
    meetings: dict[str, uuid.UUID] = field(default_factory=dict)


def insert_seed_base(connection: Connection) -> SeedBase:
    seed = SeedBase()
    for key, name, email, is_pm, is_admin, call_names in USERS:
        user_id = connection.execute(
            text(
                "INSERT INTO users (name, email, password_hash, must_change_password, is_pm,"
                " is_admin) VALUES (:name, :email, :hash, false, :is_pm, :is_admin) RETURNING id"
            ),
            {
                "name": name,
                "email": email,
                "hash": UNUSABLE_PASSWORD_HASH,
                "is_pm": is_pm,
                "is_admin": is_admin,
            },
        ).scalar_one()
        seed.users[key] = user_id
        for call_name in call_names:
            connection.execute(
                text("INSERT INTO user_call_names (user_id, call_name) VALUES (:u, :c)"),
                {"u": user_id, "c": call_name},
            )
    for key, name, members in MEETINGS:
        meeting_id = connection.execute(
            text("INSERT INTO meetings (name) VALUES (:name) RETURNING id"), {"name": name}
        ).scalar_one()
        seed.meetings[key] = meeting_id
        for member in members:
            connection.execute(
                text("INSERT INTO meeting_participants (meeting_id, user_id) VALUES (:m, :u)"),
                {"m": meeting_id, "u": seed.users[member]},
            )
    return seed
