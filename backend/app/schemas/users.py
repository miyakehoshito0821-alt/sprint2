"""Request bodies for the user administration operations (05 API-27, API-29, API-31). The rules
match FN-02's (app/oneoff/inputs.py) but answer with 05 §0.7's rule names."""

from typing import Annotated

from pydantic import AfterValidator, Field
from pydantic_core import PydanticCustomError

from app.schemas.base import ApiModel, TrimmedStr


def _email(value: str) -> str:
    # 05 API-27: exactly one @, kept in lower case (R-17-2 compares addresses so)
    if value.count("@") != 1:
        raise PydanticCustomError("format", "an e-mail address needs exactly one @")
    return value.lower()


def _no_repeats(values: list[str]) -> list[str]:
    if len(set(values)) != len(values):
        raise PydanticCustomError("duplicate", "call names must not repeat")
    return values


Name = Annotated[TrimmedStr, Field(max_length=100)]
Email = Annotated[TrimmedStr, Field(min_length=3, max_length=254), AfterValidator(_email)]
CallName = Annotated[TrimmedStr, Field(max_length=50)]
# R-17-7: up to 10 per user, trimmed, none blank, no repeats
CallNames = Annotated[list[CallName], Field(max_length=10), AfterValidator(_no_repeats)]


class AddUser(ApiModel):
    """API-27"""

    name: Name
    email: Email
    call_names: CallNames = []


class RolesUpdate(ApiModel):
    """API-29: the value of both roles; the screen sends the one pressed turned over."""

    is_pm: bool
    is_admin: bool


class CallNamesUpdate(ApiModel):
    """API-31: the whole list, which replaces the current one."""

    call_names: CallNames
