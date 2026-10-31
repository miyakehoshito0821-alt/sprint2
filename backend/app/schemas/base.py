"""Base for request and response bodies (05 §0.1)."""

from typing import Annotated

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict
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

# Passwords and the login address: kept as sent, but empty counts as missing (rule "required").
RequiredStr = Annotated[str, AfterValidator(_not_blank)]
