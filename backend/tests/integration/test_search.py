"""API-26 検索 against the database (07 TC-21-01・02・04・05・06, TC-25-03; Scope 2, F-21, F-25)."""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, text

from tests.api_client import As, Clock, candidate, confirm, create_draft, save_candidates, todo
from tests.seed import SeedBase


def search(client: TestClient, **params: Any) -> Any:
    return client.get("/api/v1/search", params={k: str(v) for k, v in params.items()})


def contents(response: Any) -> list[str]:
    assert response.status_code == 200, response.json()
    return [r["content"] for r in response.json()["results"]]


def validation(response: Any) -> list[dict[str, Any]]:
    assert response.status_code == 400
    error: dict[str, Any] = response.json()["error"]
    assert error["code"] == "E-VALIDATION"
    return list(error["details"])


def test_only_the_meetings_the_user_takes_part_in(as_: As, seed: SeedBase) -> None:
    # TC-21-01 (AC-21-1, R-21-1): U4 is in M1 but not in M3; U1 is in both
    client = as_("U1")
    confirm(client, seed.meetings["M1"], [candidate("decision", "M1 のリリースノート")])
    confirm(client, seed.meetings["M3"], [candidate("open", "M3 のリリースノート")])
    confirm(client, seed.meetings["M1"], [candidate("decision", "関係のない決定")])

    assert contents(search(as_("U4"), q="リリースノート")) == ["M1 のリリースノート"]
    assert sorted(contents(search(as_("U1"), q="リリースノート"))) == [
        "M1 のリリースノート",
        "M3 のリリースノート",
    ]


def test_the_raw_text_and_drafts_are_not_searched(as_: As, seed: SeedBase) -> None:
    # TC-21-02 (AC-21-2, R-21-1, R-21-2)
    client, m1 = as_("U1"), seed.meetings["M1"]
    confirm(client, m1, [candidate("decision", "決定")], rawText="田中: ログ容量が足りません")
    draft = create_draft(client, m1).json()["sessionId"]
    save_candidates(client, draft, [candidate("decision", "ログ容量を増やす")])

    assert contents(search(client, q="ログ容量")) == []


def test_a_result_opens_its_session(as_: As, seed: SeedBase) -> None:
    # TC-21-03's data (AC-21-3): each result names its meeting and its session
    client, m3 = as_("U1"), seed.meetings["M3"]
    session_id = confirm(client, m3, [todo(seed.users["U2"], "告知文")]).json()["sessionId"]

    result = search(client, q="告知").json()["results"][0]

    item_id = client.get(f"/api/v1/sessions/{session_id}/items").json()["items"][0]["id"]
    assert result == {
        "itemId": item_id,
        "kind": "todo",
        "content": "告知文",
        "meeting": {"id": str(m3), "name": "通知告知打ち合わせ"},
        "session": {"id": session_id, "heldOn": "2026-10-20"},
    }


def test_at_most_200_results(as_: As, seed: SeedBase) -> None:
    # TC-21-04 (05 API-26 truncated, S-10.E-08)
    client, m1 = as_("U1"), seed.meetings["M1"]
    confirm(client, m1, [candidate("decision", f"該当 {n:03}") for n in range(201)])

    body = search(client, q="該当").json()

    assert len(body["results"]) == 200
    assert body["truncated"] is True
    assert search(client, q="該当 00").json()["truncated"] is False


def test_no_keyword_gives_everything_newest_first(as_: As, seed: SeedBase, clock: Clock) -> None:
    # TC-21-05 (03 S-10 初期), and 05 API-26 step 4's order: held_on, then created_at and id,
    # newest first, then position
    client, m1, m3 = as_("U1"), seed.meetings["M1"], seed.meetings["M3"]
    confirm(
        client,
        m1,
        [candidate("decision", "10-13 の 0"), candidate("open", "10-13 の 1")],
        held_on="2026-10-13",
    )
    clock.advance(minutes=1)
    confirm(client, m3, [candidate("decision", "10-13 のあとの回")], held_on="2026-10-13")
    confirm(client, m1, [candidate("decision", "10-20 の")], held_on="2026-10-20")
    confirm(client, m1, [candidate("decision", "10-06 の")], held_on="2026-10-06")

    assert contents(search(client)) == [
        "10-20 の",
        "10-13 のあとの回",
        "10-13 の 0",
        "10-13 の 1",
        "10-06 の",
    ]
    assert contents(search(client, q="  ")) == contents(search(client))  # trimmed to empty


def test_period_and_meeting_filters(as_: As, seed: SeedBase) -> None:
    # TC-25-03 (AC-25-3, R-25-2) and the meeting filter (S-10.E-02); a meeting the user is not in
    # gives no results (05 API-26 meetingId)
    client, m1, m3 = as_("U1"), seed.meetings["M1"], seed.meetings["M3"]
    for held_on in ("2026-10-06", "2026-10-13", "2026-10-20"):
        confirm(client, m1, [candidate("decision", f"{held_on} の該当")], held_on=held_on)
    confirm(client, m3, [candidate("decision", "M3 の該当")], held_on="2026-10-13")

    assert sorted(
        contents(search(client, q="該当", heldFrom="2026-10-10", heldTo="2026-10-15"))
    ) == [
        "2026-10-13 の該当",
        "M3 の該当",
    ]
    assert contents(search(client, q="該当", meetingId=m3)) == ["M3 の該当"]
    assert contents(search(client, heldFrom="2026-10-20")) == ["2026-10-20 の該当"]
    assert contents(search(client, heldTo="2026-10-06")) == ["2026-10-06 の該当"]
    assert contents(search(as_("U4"), q="該当", meetingId=m3)) == []


def test_like_wildcards_are_plain_characters(as_: As, seed: SeedBase) -> None:
    # 05 API-26 step 3: %, _ and \ are escaped; the match ignores case
    client = as_("U1")
    confirm(
        client,
        seed.meetings["M1"],
        [
            candidate("decision", "達成率 100%"),
            candidate("decision", "達成率 1000"),
            candidate("decision", "file_name"),
            candidate("decision", "filename"),
            candidate("decision", "C:\\temp"),
            candidate("decision", "Release Note"),
        ],
    )

    assert contents(search(client, q="100%")) == ["達成率 100%"]
    assert contents(search(client, q="_")) == ["file_name"]
    assert contents(search(client, q="\\")) == ["C:\\temp"]
    assert contents(search(client, q="release note")) == ["Release Note"]


@pytest.mark.parametrize(
    ("params", "expected"),
    [
        ({"heldFrom": "2026-10-20", "heldTo": "2026-10-13"}, [("heldTo", "range")]),  # TC-21-06
        ({"q": "あ" * 101}, [("q", "max_length")]),
        ({"meetingId": "not-a-uuid"}, [("meetingId", "format")]),
        ({"heldFrom": "2026-13-01"}, [("heldFrom", "format")]),
    ],
)
def test_search_validation(
    as_: As, seed: SeedBase, params: dict[str, Any], expected: list[tuple[str, str]]
) -> None:
    details = validation(search(as_("U1"), **params))
    assert [(d["field"], d["rule"]) for d in details] == expected


def test_a_keyword_of_100_characters_is_accepted(as_: As, seed: SeedBase) -> None:
    assert search(as_("U1"), q=" " + "あ" * 100 + " ").status_code == 200


def test_search_needs_a_login(client: TestClient, db: Connection, seed: SeedBase) -> None:
    response = client.get("/api/v1/search")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "E-UNAUTHORIZED"
    assert db.execute(text("SELECT count(*) FROM items")).scalar_one() == 0
