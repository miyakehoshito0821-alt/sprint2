"""API-34 死活確認 (07 §2.29 TC-C-01, TC-C-02). Needs the PostgreSQL from docker compose."""

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from app.config import Settings
from app.db import get_engine
from app.main import app


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_health_ok_when_database_is_reachable(client: TestClient) -> None:
    # TC-C-01
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_unavailable_when_database_is_unreachable(client: TestClient) -> None:
    # TC-C-02: point the app at a port nothing listens on, standing in for a stopped DB.
    unreachable = Settings(database_host="127.0.0.1", database_port=1)
    engine = create_engine(unreachable.database_url, connect_args={"connect_timeout": 1})
    app.dependency_overrides[get_engine] = lambda: engine

    response = client.get("/api/health")

    assert response.status_code == 503
    assert response.json() == {
        "error": {"code": "E-UNAVAILABLE", "message": "database is unreachable", "details": []}
    }
