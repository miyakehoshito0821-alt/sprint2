"""Scope 1 publishes no Scope 2 operation (07 TC-SC-07, 05 §0.1): the OpenAPI the frontend's client
is generated from has none of API-10 and 30, nor their paths.

07 §0.5: each Scope 2 task takes its feature's part out of here, and its own TC- rows check that
the feature is there. Taken out so far: API-14, API-18, API-19 and API-33, API-12's createdBy and
API-13's rawText and candidates (task 28, F-19); Item's carryoverCount (task 31, F-26); API-26
(task 32, F-21); API-27, 29, 31 and API-32's callNames (task 33, F-17). With the last of them,
TC-SC-08 has no part left.
"""

from app.main import app

# 05 §1: operationId and method / path of the Scope 2 operations
SCOPE_2 = {
    "endMeeting": ("post", "/api/v1/meetings/{meetingId}/end"),
    "reissuePassword": ("post", "/api/v1/admin/users/{userId}/temporary-password"),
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
