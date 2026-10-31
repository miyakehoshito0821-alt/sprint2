"""ONEOFF_INPUT of FN-02 and FN-03 (06 §1). Names, e-mail addresses and call names follow API-27's
rules; temporary passwords follow R-03-1 (12 characters or more) and, for FN-02, R-02-1 (all
different). Error messages never contain the input values, so a temporary password cannot reach the
logs (N-08).
"""

from typing import Annotated, Literal, Self

from pydantic import AfterValidator, ConfigDict, Field, model_validator

from app.schemas.base import ApiModel, TrimmedStr


def _email(value: str) -> str:
    if value.count("@") != 1:
        raise ValueError("an e-mail address needs exactly one @")
    return value.lower()


Name = Annotated[TrimmedStr, Field(max_length=100)]
Email = Annotated[TrimmedStr, Field(min_length=3, max_length=254), AfterValidator(_email)]
CallName = Annotated[TrimmedStr, Field(max_length=50)]
TemporaryPassword = Annotated[str, Field(min_length=12)]


def _unique(values: list[str]) -> list[str]:
    if len(set(values)) != len(values):
        raise ValueError("call names must not repeat")
    return values


CallNames = Annotated[list[CallName], Field(max_length=10), AfterValidator(_unique)]


class _OneOffModel(ApiModel):
    # hide_input_in_errors: a temporary password never appears in an error message.
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)


class InitialUser(_OneOffModel):
    name: Name
    email: Email
    is_pm: bool = False
    is_admin: bool = False
    call_names: CallNames = []
    temporary_password: TemporaryPassword


class InitialUsersInput(_OneOffModel):
    users: Annotated[list[InitialUser], Field(min_length=1)]

    @model_validator(mode="after")
    def _roster_rules(self) -> Self:
        if not any(user.is_admin for user in self.users):
            raise ValueError("at least one administrator is required (R-02-4)")
        if len({user.temporary_password for user in self.users}) != len(self.users):
            raise ValueError("temporary passwords must all differ (R-02-1)")
        if len({user.email for user in self.users}) != len(self.users):
            raise ValueError("e-mail addresses must all differ (R-17-2)")
        return self


class UserAdminInput(_OneOffModel):
    action: Literal["reset", "add"]
    email: Email
    name: Name | None = None
    call_names: CallNames = []
    temporary_password: TemporaryPassword

    @model_validator(mode="after")
    def _add_needs_a_name(self) -> Self:
        if self.action == "add" and self.name is None:
            raise ValueError("add needs a name (R-17-6)")
        return self
