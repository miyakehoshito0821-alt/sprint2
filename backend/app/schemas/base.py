"""Base for request and response bodies (05 §0.1)."""

import datetime
from typing import Annotated

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    PlainSerializer,
    WithJsonSchema,
)
from pydantic.alias_generators import to_camel
from pydantic_core import PydanticCustomError


class ApiModel(BaseModel):
    """JSON keys are camelCase; Python attributes stay snake_case."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        validate_by_alias=True,
        validate_by_name=True,
        serialize_by_alias=True,
    )


def _strip(value: object) -> object:
    # str.strip() also removes full-width spaces (U+3000), as 05 §0.1 requires.
    return value.strip() if isinstance(value, str) else value


def _not_blank(value: str) -> str:
    if not value:
        raise PydanticCustomError("required", "must not be blank")
    return value


# Names, e-mail addresses, contents, call names and search keywords: trimmed before validation,
# and blank counts as missing (rule "required"). Lengths are counted in code points (len()),
# the same as char_length in the database and `[...text].length` in the browser.
TrimmedStr = Annotated[str, BeforeValidator(_strip), AfterValidator(_not_blank)]

# An excluded candidate's content: trimmed like any content, but it may be left blank (04 T-11).
StrippedStr = Annotated[str, BeforeValidator(_strip)]

# Passwords and the login address: kept as sent, but empty counts as missing (rule "required").
RequiredStr = Annotated[str, AfterValidator(_not_blank)]


def _utc_seconds(value: datetime.datetime) -> str:
    return value.astimezone(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


# 05 §0.1: date-times go out as ISO 8601 UTC without fractions of a second (2026-10-29T05:00:00Z).
UtcDatetime = Annotated[
    datetime.datetime,
    PlainSerializer(_utc_seconds, return_type=str),
    WithJsonSchema({"type": "string", "format": "date-time"}),
]
