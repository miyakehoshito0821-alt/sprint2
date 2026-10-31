"""Input checks of FN-02 / FN-03 (06 §1): the same rules as API-27, plus R-02-1, R-02-4, R-03-1.
Nothing here touches the database. The passwords below are fictional test values (N-08).
"""

from typing import Any

import pytest
from pydantic import ValidationError

from app.oneoff.inputs import InitialUsersInput, UserAdminInput


def user(n: int, **overrides: Any) -> dict[str, Any]:
    return {
        "name": f"利用者 {n}",
        "email": f"user{n}@example.com",
        "isPm": False,
        "isAdmin": n == 1,
        "callNames": [f"利用者{n}さん"],
        "temporaryPassword": f"test-only-temporary-{n:02d}",
    } | overrides


def users(*items: dict[str, Any]) -> dict[str, Any]:
    return {"users": list(items)}


def test_a_valid_roster_passes() -> None:
    parsed = InitialUsersInput.model_validate(users(*(user(n) for n in range(1, 9))))
    assert len(parsed.users) == 8


def test_names_and_emails_are_trimmed_and_emails_lowercased() -> None:
    parsed = InitialUsersInput.model_validate(
        users(user(1, name="　田中 大輔 ", email=" Tanaka@Example.com "))
    )
    assert parsed.users[0].name == "田中 大輔"
    assert parsed.users[0].email == "tanaka@example.com"


def test_duplicate_temporary_passwords_are_rejected() -> None:
    # TC-02-02, R-02-1
    same = "test-only-temporary-xx"
    with pytest.raises(ValidationError, match="temporary passwords must all differ"):
        InitialUsersInput.model_validate(
            users(user(1, temporaryPassword=same), user(2, temporaryPassword=same))
        )


def test_no_administrator_is_rejected() -> None:
    # TC-02-04, R-02-4
    with pytest.raises(ValidationError, match="at least one administrator"):
        InitialUsersInput.model_validate(users(user(1, isAdmin=False), user(2)))


def test_duplicate_emails_are_rejected() -> None:
    with pytest.raises(ValidationError, match="e-mail addresses must all differ"):
        InitialUsersInput.model_validate(users(user(1), user(2, email="USER1@example.com")))


@pytest.mark.parametrize(
    "overrides",
    [
        {"temporaryPassword": "short-11chr"},  # R-03-1: 12 characters or more
        {"name": "  "},
        {"name": "x" * 101},
        {"email": "no-at-sign.example.com"},
        {"email": "two@@example.com"},
        {"callNames": [f"呼び方{n}" for n in range(11)]},  # R-17-7: 10 at most
        {"callNames": ["ヤマちゃん", "ヤマちゃん"]},
        {"callNames": ["x" * 51]},
    ],
)
def test_api_27_rules_apply(overrides: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        InitialUsersInput.model_validate(users(user(1, **overrides)))


def test_user_admin_reset_needs_only_email_and_password() -> None:
    parsed = UserAdminInput.model_validate(
        {"action": "reset", "email": "User1@example.com", "temporaryPassword": "test-only-reset-01"}
    )
    assert parsed.email == "user1@example.com"


def test_user_admin_add_needs_a_name() -> None:
    with pytest.raises(ValidationError, match="add needs a name"):
        UserAdminInput.model_validate(
            {"action": "add", "email": "new@example.com", "temporaryPassword": "test-only-add-01"}
        )


def test_user_admin_unknown_action_is_rejected() -> None:
    with pytest.raises(ValidationError):
        UserAdminInput.model_validate(
            {"action": "delete", "email": "x@example.com", "temporaryPassword": "test-only-x-0001"}
        )


def test_errors_never_echo_the_temporary_password() -> None:
    secret = "test-only-short"
    with pytest.raises(ValidationError) as caught:
        InitialUsersInput.model_validate(users(user(1, temporaryPassword=secret[:5])))
    assert secret[:5] not in str(caught.value)
