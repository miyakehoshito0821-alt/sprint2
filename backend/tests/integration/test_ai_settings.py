"""F-08 AI 抽出の設定 against the database (07 §2.8 TC-08-01, 03, 04 and the API-16 part of
TC-08-02; its API-17 part comes with API-17 in task 18)."""

from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import Connection, Row, text

from tests.api_client import FETCH, NOW, As, Clock
from tests.seed import SeedBase

URL = "/api/v1/settings/ai-extraction"


def row(db: Connection) -> Row[Any]:
    return db.execute(
        text("SELECT ai_extraction_enabled, updated_by, updated_at FROM system_settings")
    ).one()


def put(client: TestClient, enabled: bool) -> Any:
    return client.put(URL, json={"enabled": enabled}, headers=FETCH)


def test_disabled_after_migration_and_readable_by_anyone(as_: As, db: Connection) -> None:
    # TC-08-01
    response = as_("U2").get(URL)

    assert response.status_code == 200
    assert response.json() == {
        "enabled": False,
        "updatedAt": row(db).updated_at.strftime("%Y-%m-%dT%H:%M:%SZ"),
    }


def test_admin_switches_it(as_: As, db: Connection, seed: SeedBase, clock: Clock) -> None:
    # TC-08-02, API-16 part
    client = as_("U6")

    on = put(client, True)
    assert on.status_code == 200
    assert on.json() == {"enabled": True, "updatedAt": "2026-10-19T01:00:00Z"}
    assert row(db).updated_by == seed.users["U6"]

    clock.advance(minutes=5)
    assert put(client, False).json()["enabled"] is False
    assert client.get(URL).json()["enabled"] is False
    assert row(db).updated_at == clock.now


def test_only_an_admin_may_switch_it(as_: As, db: Connection) -> None:
    # TC-08-03
    before = row(db)

    response = put(as_("U1"), True)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "E-FORBIDDEN"
    assert row(db) == before


def test_same_value_changes_nothing(as_: As, db: Connection, clock: Clock) -> None:
    # TC-08-04
    before = row(db)
    clock.now = NOW

    response = put(as_("U6"), False)

    assert response.status_code == 200
    assert row(db) == before
