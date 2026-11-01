"""Request bodies for the session operations (05 §3 CandidateIn, API-14, API-17, API-18, API-20,
API-33).

Pydantic checks the shape of the body: types and formats, lengths, counts and repeats. The rules
that depend on whether a candidate is excluded, or on the meeting's participants, are checked by
app/services/confirm.py, which reports every candidate's errors at once (05 API-20 step 5).
"""

import datetime
import uuid
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, AwareDatetime, BeforeValidator, Field
from pydantic_core import PydanticCustomError

from app.schemas.base import ApiModel, StrippedStr

Kind = Literal["decision", "todo", "open"]


def _no_repeats[T](values: list[T]) -> list[T]:
    if len(set(values)) != len(values):
        raise PydanticCustomError("duplicate", "values repeat")
    return values


def _blank_date_is_missing(value: Any) -> Any:
    # 05 API-14 step 4: an empty 開催日 is `required`, a malformed one `format`.
    if value == "":
        raise PydanticCustomError("required", "must not be blank")
    return value


def _not_only_spaces(value: str) -> str:
    # 05 API-14: the 原文 is kept as sent, but blank or spaces only is `required`.
    if not value.strip():
        raise PydanticCustomError("required", "must not be blank")
    return value


# 05 API-14: 開催日 and 原文, shared by API-17 and API-20.
HeldOn = Annotated[datetime.date, BeforeValidator(_blank_date_is_missing)]
RawText = Annotated[str, Field(max_length=50000), AfterValidator(_not_only_spaces)]


class CandidateIn(ApiModel):
    id: uuid.UUID
    kind: Kind
    content: Annotated[StrippedStr, Field(max_length=2000)]
    assignee_id: uuid.UUID | None
    due_on: datetime.date | None
    ai_assignee_unconfirmed: bool
    ai_due_unconfirmed: bool
    source: Literal["ai", "manual"]
    excluded_at: AwareDatetime | None


def _ids_do_not_repeat(candidates: list[CandidateIn]) -> list[CandidateIn]:
    _no_repeats([c.id for c in candidates])
    return candidates


class CreateSession(ApiModel):
    """API-14: the 開催日, participants and 原文 taken in on S-07 (Scope 2)."""

    session_id: uuid.UUID
    held_on: HeldOn
    participant_ids: Annotated[list[uuid.UUID], Field(max_length=50), AfterValidator(_no_repeats)]
    raw_text: RawText


# API-20 takes API-14's fields and the candidates.
class ConfirmSession(CreateSession):
    """API-20. The order of `candidates` becomes the items' position."""

    candidates: Annotated[
        list[CandidateIn],
        Field(max_length=300),
        AfterValidator(_ids_do_not_repeat),
    ]


class ExtractRequest(ApiModel):
    """API-17"""

    held_on: HeldOn
    raw_text: RawText


class SaveCandidates(ApiModel):
    """API-18: every candidate of the draft. Their order becomes the position (04 T-09)."""

    candidates: Annotated[
        list[CandidateIn],
        Field(max_length=300),
        AfterValidator(_ids_do_not_repeat),
    ]


class ConfirmDraft(ApiModel):
    """API-33: the candidates to confirm, under the same rules as API-20's."""

    candidates: Annotated[
        list[CandidateIn],
        Field(max_length=300),
        AfterValidator(_ids_do_not_repeat),
    ]
