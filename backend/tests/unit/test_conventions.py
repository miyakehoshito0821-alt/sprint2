"""Shared API conventions (05 §0.1, §0.4–§0.7, §0.9): error shape, E-VALIDATION rules, CSRF,
camelCase, trimming and character counting (TC-U-17), logging, OpenAPI export.

A small app is built here with the same handlers and dependencies the real routers use.
"""

import datetime
import json
import logging
import re
import uuid
from pathlib import Path
from typing import Annotated

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from pydantic import Field

from app.api.deps import require_csrf_header
from app.api.errors import ApiError, install_error_handlers
from app.export_openapi import write_openapi
from app.log import JsonFormatter
from app.schemas.base import ApiModel, TrimmedStr, UtcDatetime

CSRF = {"X-Requested-With": "fetch"}


class Candidate(ApiModel):
    content: Annotated[TrimmedStr, Field(max_length=2)]
    assignee_id: uuid.UUID | None = None


class Body(ApiModel):
    meeting_name: Annotated[TrimmedStr, Field(max_length=5)]
    candidates: Annotated[list[Candidate], Field(max_length=3)] = []


def build_app() -> FastAPI:
    app = FastAPI()
    install_error_handlers(app)

    @app.post("/echo", operation_id="echo", dependencies=[Depends(require_csrf_header)])
    def echo(body: Body) -> Body:
        return body

    @app.get("/boom", operation_id="listMyTodos")
    def boom() -> None:
        raise RuntimeError("secret detail that must not reach the client")

    @app.get("/conflict", operation_id="endMeeting")
    def conflict() -> None:
        raise ApiError(409, "E-MEETING-ENDED", "meeting already ended")

    return app


@pytest.fixture
def client() -> TestClient:
    return TestClient(build_app(), raise_server_exceptions=False)


def details(response_json: dict[str, dict[str, object]]) -> object:
    return response_json["error"]["details"]


def test_camel_case_in_and_out(client: TestClient) -> None:
    response = client.post("/echo", json={"meetingName": "定例"}, headers=CSRF)
    assert response.status_code == 200
    assert response.json() == {"meetingName": "定例", "candidates": []}


def test_missing_field_is_required(client: TestClient) -> None:
    response = client.post("/echo", json={}, headers=CSRF)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "E-VALIDATION"
    assert details(response.json()) == [{"field": "meetingName", "rule": "required"}]


def test_blank_after_trimming_full_width_spaces_is_required(client: TestClient) -> None:
    response = client.post("/echo", json={"meetingName": " 　 "}, headers=CSRF)
    assert details(response.json()) == [{"field": "meetingName", "rule": "required"}]


def test_surrounding_spaces_are_trimmed(client: TestClient) -> None:
    response = client.post("/echo", json={"meetingName": "　定例 "}, headers=CSRF)
    assert response.json()["meetingName"] == "定例"


def test_too_long_is_max_length(client: TestClient) -> None:
    response = client.post("/echo", json={"meetingName": "123456"}, headers=CSRF)
    assert details(response.json()) == [{"field": "meetingName", "rule": "max_length"}]


def test_length_counts_code_points(client: TestClient) -> None:
    # TC-U-17: "e" + combining acute accent is 2 code points, as `[...text].length` counts it.
    ok = client.post(
        "/echo", json={"meetingName": "x", "candidates": [{"content": "é"}]}, headers=CSRF
    )
    too_long = client.post(
        "/echo", json={"meetingName": "x", "candidates": [{"content": "😀😀😀"}]}, headers=CSRF
    )
    assert ok.status_code == 200
    assert details(too_long.json()) == [
        {"field": "candidates[0].content", "rule": "max_length", "index": 0}
    ]


def test_candidate_errors_carry_the_index(client: TestClient) -> None:
    body = {
        "meetingName": "x",
        "candidates": [{"content": "a"}, {"content": "b", "assigneeId": "not-a-uuid"}],
    }
    response = client.post("/echo", json=body, headers=CSRF)
    assert details(response.json()) == [
        {"field": "candidates[1].assigneeId", "rule": "format", "index": 1}
    ]


def test_too_many_items_is_max_items(client: TestClient) -> None:
    body = {"meetingName": "x", "candidates": [{"content": "a"}] * 4}
    response = client.post("/echo", json=body, headers=CSRF)
    assert details(response.json()) == [{"field": "candidates", "rule": "max_items"}]


def test_write_without_csrf_header_is_rejected_before_the_body_is_read(client: TestClient) -> None:
    # 05 §0.4: checked before processing, so even an invalid body gets E-CSRF.
    response = client.post("/echo", json={})
    assert response.status_code == 403
    assert response.json() == {
        "error": {"code": "E-CSRF", "message": "missing X-Requested-With header", "details": []}
    }


def test_every_write_of_the_real_app_needs_the_csrf_header() -> None:
    # TC-C-03, for every route (05 §0.4): the check is attached route by route, so one left out
    # would only show here. The writes come from the committed openapi.json, which CI checks is
    # what the app exports (the app's cached schema could carry a route another test added);
    # without the header each is refused before the login check, and with it by something else
    from app.main import app

    spec = json.loads((Path(__file__).parents[2] / "openapi.json").read_text(encoding="utf-8"))
    writes = [
        (method.upper(), re.sub(r"\{[^}]+\}", str(uuid.uuid4()), path))
        for path, item in spec["paths"].items()
        for method in item
        if method in ("post", "put", "patch", "delete")
    ]
    assert len(writes) == 19  # 05 §1: every POST, PUT, PATCH and DELETE

    with TestClient(app, raise_server_exceptions=False) as real:
        for method, url in writes:
            refused = real.request(method, url, json={})
            assert (method, url, refused.status_code) == (method, url, 403)
            assert refused.json()["error"]["code"] == "E-CSRF", (method, url)
            allowed = real.request(method, url, json={}, headers=CSRF)
            # some answer with no body (logout's 204); only a 403 can carry E-CSRF
            assert allowed.status_code != 403 or allowed.json()["error"]["code"] != "E-CSRF", (
                method,
                url,
            )


def test_api_error_uses_the_common_shape(client: TestClient) -> None:
    response = client.get("/conflict")
    assert response.status_code == 409
    assert response.json() == {
        "error": {"code": "E-MEETING-ENDED", "message": "meeting already ended", "details": []}
    }


def test_unexpected_error_is_e_internal_without_details(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    # TC-C-04 (shape part): no stack trace or exception text in the response.
    with caplog.at_level(logging.ERROR):
        response = client.get("/boom")
    assert response.status_code == 500
    assert response.json() == {
        "error": {"code": "E-INTERNAL", "message": "internal error", "details": []}
    }
    record = next(r for r in caplog.records if getattr(r, "code", None) == "E-INTERNAL")
    assert record.__dict__["operation"] == "listMyTodos"


def test_json_formatter_writes_the_05_logging_fields() -> None:
    record = logging.LogRecord("app", logging.ERROR, __file__, 1, "server error", None, None)
    record.operation = "listMyTodos"
    record.code = "E-INTERNAL"
    record.user = "0192f0c8-0000-7000-8000-000000000000"
    line = json.loads(JsonFormatter().format(record))
    assert line["message"] == "server error"
    assert line["operation"] == "listMyTodos"
    assert line["code"] == "E-INTERNAL"
    assert line["user"] == "0192f0c8-0000-7000-8000-000000000000"
    assert line["time"].endswith("Z")


def test_openapi_export_writes_the_app_schema(tmp_path: Path) -> None:
    path = tmp_path / "openapi.json"
    write_openapi(path)
    spec = json.loads(path.read_text())
    operation_ids = {op["operationId"] for item in spec["paths"].values() for op in item.values()}
    assert "getHealth" in operation_ids


def test_openapi_documents_400_e_validation_not_422(tmp_path: Path) -> None:
    # 05 §0.6: validation errors are 400 E-VALIDATION; FastAPI's 422 is never returned
    path = tmp_path / "openapi.json"
    write_openapi(path)
    spec = json.loads(path.read_text())
    login = spec["paths"]["/api/v1/auth/login"]["post"]["responses"]
    assert "422" not in login
    assert login["400"] == {"description": "E-VALIDATION"}
    assert "HTTPValidationError" not in spec["components"]["schemas"]


def test_datetimes_are_utc_without_fractions() -> None:
    # 05 §0.1: ISO 8601 in UTC, no fractions of a second
    class Stamp(ApiModel):
        at: UtcDatetime
        maybe: UtcDatetime | None = None

    tokyo = datetime.timezone(datetime.timedelta(hours=9))
    value = datetime.datetime(2026, 10, 29, 14, 0, 0, 123456, tzinfo=tokyo)

    assert Stamp(at=value).model_dump(mode="json") == {"at": "2026-10-29T05:00:00Z", "maybe": None}
