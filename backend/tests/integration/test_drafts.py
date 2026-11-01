"""F-19 下書き (Scope 2) against the database: API-14, API-19, and the reads of a draft through
API-12 and API-13 (07 TC-19-*, TC-26-06, and the API-14 / API-19 parts of TC-04-02, TC-06-02,
TC-06-03, TC-06-05, TC-06-10, TC-11-06, TC-24-01).
"""

import datetime
import uuid
from typing import Any

import pytest
from sqlalchemy import Connection, text

from tests.api_client import FETCH, As, Clock, confirm, create_draft, todo
from tests.seed import SeedBase

FORBIDDEN = {"error": {"code": "E-FORBIDDEN", "message": "forbidden", "details": []}}


def count(db: Connection, table: str) -> int:
    n: int = db.execute(text(f"SELECT count(*) FROM {table}")).scalar_one()
    return n


def ref(seed: SeedBase, key: str, name: str) -> dict[str, Any]:
    return {"id": str(seed.users[key]), "name": name, "isActive": True}


def validation(response: Any) -> list[dict[str, Any]]:
    assert response.status_code == 400
    error: dict[str, Any] = response.json()["error"]
    assert error["code"] == "E-VALIDATION"
    return list(error["details"])


def end_meeting(db: Connection, seed: SeedBase, key: str) -> None:
    db.execute(
        text("UPDATE meetings SET ended_at = now(), ended_by = :u WHERE id = :m"),
        {"u": seed.users["U1"], "m": seed.meetings[key]},
    )


# --- API-14 開催回の作成（下書き） ---


def test_create_draft(as_: As, db: Connection, seed: SeedBase, clock: Clock) -> None:
    # F-19 正常フロー 1, R-06-5 (U8 has no role)
    u = seed.users
    raw_text = "田中: 今日の議題は3点です。\n\n  佐藤: 了解です。  \n"
    response = create_draft(
        as_("U8"),
        seed.meetings["M1"],
        participantIds=[str(u["U1"]), str(u["U8"])],
        rawText=raw_text,
    )

    assert response.status_code == 201
    session_id = response.json()["sessionId"]
    assert response.json() == {"sessionId": session_id}
    row = db.execute(
        text(
            "SELECT meeting_id, held_on, status, raw_text, created_by, updated_by, created_at,"
            " confirmed_by FROM sessions WHERE id = :s"
        ),
        {"s": session_id},
    ).one()
    assert tuple(row) == (
        seed.meetings["M1"],
        datetime.date(2026, 10, 20),
        "draft",
        raw_text,
        u["U8"],
        u["U8"],
        clock.now,
        None,
    )
    participants = db.execute(
        text("SELECT user_id FROM session_participants WHERE session_id = :s"), {"s": session_id}
    )
    assert set(participants.scalars()) == {u["U1"], u["U8"]}
    assert count(db, "items") == 0


@pytest.mark.parametrize("held_on", [None, ""])
def test_draft_held_on_is_required(as_: As, db: Connection, seed: SeedBase, held_on: Any) -> None:
    # TC-06-02, the API-14 part
    response = create_draft(as_("U1"), seed.meetings["M1"], heldOn=held_on)

    assert validation(response) == [{"field": "heldOn", "rule": "required"}]
    assert count(db, "sessions") == 0


def test_draft_raw_text_rules(as_: As, seed: SeedBase) -> None:
    # TC-06-03 (N-02) and 05 API-14 step 4, on API-14: code points, blank is `required`
    client, m1 = as_("U1"), seed.meetings["M1"]

    too_long = create_draft(client, m1, rawText="😀" * 50001)
    assert validation(too_long) == [{"field": "rawText", "rule": "max_length"}]
    assert validation(create_draft(client, m1, rawText=" \n　")) == [
        {"field": "rawText", "rule": "required"}
    ]
    assert create_draft(client, m1, rawText="😀" * 50000).status_code == 201


def test_draft_participants_come_from_the_meeting(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-06-05, the API-14 part (R-06-2): U4 is not in M3
    u = seed.users
    client, m3 = as_("U1"), seed.meetings["M3"]

    outsider = create_draft(client, m3, participantIds=[str(u["U1"]), str(u["U4"])])
    repeated = create_draft(client, m3, participantIds=[str(u["U1"]), str(u["U1"])])

    assert validation(outsider) == [{"field": "participantIds", "rule": "not_participant"}]
    assert validation(repeated) == [{"field": "participantIds", "rule": "duplicate"}]
    assert count(db, "sessions") == 0


def test_same_draft_id_twice(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-06-10, the API-14 part (05 §0.8): the second request creates nothing
    client, session_id = as_("U1"), str(uuid.uuid4())
    assert create_draft(client, seed.meetings["M1"], sessionId=session_id).status_code == 201

    again = create_draft(client, seed.meetings["M1"], sessionId=session_id, heldOn="2026-10-27")

    assert again.status_code == 409
    assert again.json()["error"] == {
        "code": "E-ALREADY-CREATED",
        "message": "the session already exists",
        "details": [{"field": "sessionId", "rule": "exists"}],
    }
    assert count(db, "sessions") == 1


def test_ended_meeting_gets_no_draft(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-24-01, the API-14 part (R-06-6, R-24-2); the meeting is ended directly until API-10
    end_meeting(db, seed, "M3")

    response = create_draft(as_("U1"), seed.meetings["M3"])

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "E-MEETING-ENDED"
    assert count(db, "sessions") == 0


@pytest.mark.parametrize("meeting", ["M3", "missing", "not-a-uuid"])
def test_draft_outside_the_meeting_is_403(
    as_: As, db: Connection, seed: SeedBase, meeting: str
) -> None:
    # TC-04-02, the API-14 part: the same 403 for a meeting U4 is not in, or one that is not there
    meeting_id = seed.meetings.get(meeting, uuid.uuid4() if meeting == "missing" else meeting)

    response = create_draft(as_("U4"), meeting_id)

    assert response.status_code == 403
    assert response.json() == FORBIDDEN
    assert count(db, "sessions") == 0


def test_draft_needs_the_csrf_header(as_: As, db: Connection, seed: SeedBase) -> None:
    body = {"sessionId": str(uuid.uuid4()), "heldOn": "2026-10-20", "participantIds": []}
    url = f"/api/v1/meetings/{seed.meetings['M1']}/sessions"

    response = as_("U1").post(url, json=body | {"rawText": "原文"})

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "E-CSRF"


# --- API-12 / API-13 on a draft ---


def test_drafts_are_listed_with_their_creator(as_: As, seed: SeedBase, clock: Clock) -> None:
    # API-12 (Scope 2): drafts and confirmed sessions together, newest first, with createdBy
    m1 = seed.meetings["M1"]
    confirmed = confirm(as_("U1"), m1, held_on="2026-10-13").json()["sessionId"]
    clock.advance(minutes=1)
    draft = create_draft(as_("U8"), m1, held_on="2026-10-20").json()["sessionId"]

    sessions = as_("U2").get(f"/api/v1/meetings/{m1}/sessions").json()["sessions"]

    assert sessions == [
        {
            "id": draft,
            "heldOn": "2026-10-20",
            "status": "draft",
            "confirmedBy": None,
            "confirmedAt": None,
            "createdBy": ref(seed, "U8", "高橋 彩"),
        },
        {
            "id": confirmed,
            "heldOn": "2026-10-13",
            "status": "confirmed",
            "confirmedBy": ref(seed, "U1", "田中 大輔"),
            "confirmedAt": "2026-10-19T01:00:00Z",
            "createdBy": ref(seed, "U1", "田中 大輔"),
        },
    ]


def test_draft_detail(as_: As, seed: SeedBase) -> None:
    # API-13 (Scope 2): another participant reads the draft and its 原文 as pasted (R-19-1)
    u = seed.users
    raw_text = "改行\n全角空白　と絵文字😀\n"
    draft = create_draft(
        as_("U8"), seed.meetings["M1"], participantIds=[str(u["U8"])], rawText=raw_text
    ).json()["sessionId"]

    session = as_("U2").get(f"/api/v1/sessions/{draft}").json()["session"]

    assert session == {
        "id": draft,
        "meetingId": str(seed.meetings["M1"]),
        "heldOn": "2026-10-20",
        "status": "draft",
        "participants": [ref(seed, "U8", "高橋 彩")],
        "confirmedBy": None,
        "confirmedAt": None,
        "rawText": raw_text,
        "candidates": [],
    }


# --- API-19 下書きの削除 ---


def delete(client: Any, session_id: Any) -> Any:
    return client.delete(f"/api/v1/sessions/{session_id}", headers=FETCH)


def test_delete_draft(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-19-03 (AC-19-3): gone from API-12, with its participants (04 Q24); R-19-1: anyone in the
    # meeting may delete it
    m1, u = seed.meetings["M1"], seed.users
    draft = create_draft(as_("U8"), m1, participantIds=[str(u["U8"])]).json()["sessionId"]
    client = as_("U2")

    response = delete(client, draft)

    assert response.status_code == 204
    assert response.content == b""
    assert client.get(f"/api/v1/meetings/{m1}/sessions").json()["sessions"] == []
    assert count(db, "sessions") == count(db, "session_participants") == 0


def test_confirmed_session_cannot_be_deleted(as_: As, db: Connection, seed: SeedBase) -> None:
    # TC-11-06 (AC-11-6, R-11-7) and TC-19-04, the API-19 part (R-19-2): the rows stay
    client = as_("U1")
    session_id = confirm(client, seed.meetings["M1"], [todo(seed.users["U2"])]).json()["sessionId"]

    response = delete(client, session_id)

    assert response.status_code == 409
    assert response.json()["error"] == {
        "code": "E-SESSION-CONFIRMED",
        "message": "the session is confirmed",
        "details": [],
    }
    assert count(db, "sessions") == count(db, "items") == 1


@pytest.mark.parametrize("target", ["outsider", "missing", "not-a-uuid", "deleted"])
def test_delete_outside_or_missing_is_403(
    as_: As, db: Connection, seed: SeedBase, target: str
) -> None:
    # TC-04-02, the API-19 part: U4 is not in M3; a deleted draft is E-FORBIDDEN (05 API-19)
    draft = create_draft(as_("U1"), seed.meetings["M3"]).json()["sessionId"]
    if target == "deleted":
        assert delete(as_("U1"), draft).status_code == 204
    session_id = {"outsider": draft, "missing": uuid.uuid4(), "not-a-uuid": "x"}.get(target, draft)
    client = as_("U4" if target == "outsider" else "U1")

    response = delete(client, session_id)

    assert response.status_code == 403
    assert response.json() == FORBIDDEN
    assert count(db, "sessions") == (0 if target == "deleted" else 1)


def test_delete_needs_the_csrf_header(as_: As, db: Connection, seed: SeedBase) -> None:
    client = as_("U1")
    draft = create_draft(client, seed.meetings["M1"]).json()["sessionId"]

    response = client.delete(f"/api/v1/sessions/{draft}")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "E-CSRF"
    assert count(db, "sessions") == 1
