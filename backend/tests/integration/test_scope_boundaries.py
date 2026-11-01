"""What the system must not have (07 TC-C-07; R-15-4, R-15-5, R-17-1, R-20-3, 05 §1): no
operation that sends a notification, records that someone has seen a list or deletes a user, no
DELETE but API-19, and no table for a change history. The lists below are 05 §1 and 04 §1 as
they are: an operation or a table added outside them fails here until both documents say so.
"""

import json
from pathlib import Path

from sqlalchemy import Connection, text

# The committed document, as 07 TC-C-07 names it. CI's "OpenAPI is up to date" step checks, in a
# process of its own, that it is what the app exports; the app's own schema here could carry a
# route another test adds for itself (test_password.py)
OPENAPI = Path(__file__).parents[2] / "openapi.json"

# 05 §1, API-01〜API-34
OPERATIONS = {
    "API-01": "login",
    "API-02": "logout",
    "API-03": "getUser",
    "API-04": "changePassword",
    "API-05": "listUsers",
    "API-06": "listMyMeetings",
    "API-07": "getMeeting",
    "API-08": "createMeeting",
    "API-09": "updateParticipants",
    "API-10": "endMeeting",
    "API-11": "adminListMeetings",
    "API-12": "listSessions",
    "API-13": "getSession",
    "API-14": "createSession",
    "API-15": "getAiEnabled",
    "API-16": "setAiEnabled",
    "API-17": "extract",
    "API-18": "saveCandidates",
    "API-19": "deleteDraft",
    "API-20": "confirmSession",
    "API-21": "listExclusions",
    "API-22": "listMeetingItems",
    "API-23": "listSessionItems",
    "API-24": "listMyTodos",
    "API-25": "updateItem",
    "API-26": "search",
    "API-27": "addUser",
    "API-28": "setUserActive",
    "API-29": "toggleRole",
    "API-30": "reissuePassword",
    "API-31": "updateCallNames",
    "API-32": "adminListUsers",
    "API-33": "confirmDraft",
    "API-34": "getHealth",
}

# 04 §1, T-01〜T-11
TABLES = {
    "T-01": "users",
    "T-02": "user_call_names",
    "T-03": "auth_sessions",
    "T-04": "system_settings",
    "T-05": "meetings",
    "T-06": "meeting_participants",
    "T-07": "sessions",
    "T-08": "session_participants",
    "T-09": "candidates",
    "T-10": "items",
    "T-11": "excluded_candidates",
}


def test_the_operations_are_05s_and_only_api_19_deletes() -> None:
    # TC-C-07, the operation part: exactly 05 §1's operations, so none that notifies, records a
    # confirmation or deletes a user (R-15-4, R-15-5, R-17-1); the one DELETE is API-19
    paths = json.loads(OPENAPI.read_text(encoding="utf-8"))["paths"]
    operations = [
        (method.upper(), operation["operationId"])
        for item in paths.values()
        for method, operation in item.items()
    ]

    assert sorted(op for _, op in operations) == sorted(OPERATIONS.values())
    assert [op for method, op in operations if method == "DELETE"] == [OPERATIONS["API-19"]]


def test_the_tables_are_04s(db: Connection) -> None:
    # TC-C-07, the table part: after the migrations, T-01〜T-11 and nothing else, so no table
    # keeps a change history (R-20-3). alembic_version is Alembic's own
    names = db.execute(
        text(
            "SELECT table_name FROM information_schema.tables"
            " WHERE table_schema = 'public' AND table_name <> 'alembic_version'"
        )
    ).scalars()

    assert sorted(names) == sorted(TABLES.values())
