"""Scope 1 publishes no Scope 2 operation (07 TC-SC-07, 05 §0.1): the OpenAPI the frontend's client
is generated from has none of API-10, 14, 18, 19, 26, 27, 29, 30, 31 and 33, nor their paths."""

from app.main import app

# 05 §1: operationId and method / path of the Scope 2 operations
SCOPE_2 = {
    "endMeeting": ("post", "/api/v1/meetings/{meetingId}/end"),
    "createSession": ("post", "/api/v1/meetings/{meetingId}/sessions"),
    "saveCandidates": ("put", "/api/v1/sessions/{sessionId}/candidates"),
    "deleteDraft": ("delete", "/api/v1/sessions/{sessionId}"),
    "search": ("get", "/api/v1/search"),
    "addUser": ("post", "/api/v1/admin/users"),
    "toggleRole": ("put", "/api/v1/admin/users/{userId}/roles"),
    "reissuePassword": ("post", "/api/v1/admin/users/{userId}/temporary-password"),
    "updateCallNames": ("put", "/api/v1/admin/users/{userId}/call-names"),
    "confirmDraft": ("post", "/api/v1/sessions/{sessionId}/confirm"),
}


def test_no_scope_2_operation_in_the_openapi() -> None:
    paths = app.openapi()["paths"]
    operations = {
        (method, path): op.get("operationId")
        for path, item in paths.items()
        for method, op in item.items()
    }

    assert set(SCOPE_2) & set(operations.values()) == set()
    assert set(SCOPE_2.values()) & set(operations) == set()


def test_no_scope_2_field_in_the_scope_1_shapes() -> None:
    # TC-SC-08 and 05 §0.1: callNames (API-32), rawText and candidates (API-13), carryoverCount
    # (Item) and createdBy (API-12) come with Scope 2
    schemas = app.openapi()["components"]["schemas"]

    assert "callNames" not in schemas["AdminUser"]["properties"]
    assert {"rawText", "candidates"} & set(schemas["SessionDetail"]["properties"]) == set()
    assert "carryoverCount" not in schemas["Item"]["properties"]
    assert "createdBy" not in schemas["SessionSummary"]["properties"]
