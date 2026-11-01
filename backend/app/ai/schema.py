"""ExtractionResult: the shape the model must return (05 §5.3), sent as the Structured Outputs
schema.

DueExpression is one object whose `type` says which of its nullable fields carry the value (05 §5.4
"AI に渡す形", kept when the provider changed to Anthropic, ADR-008). Structured Outputs does not
support numeric range constraints, so the validators below enforce 05 §5.3's ranges and shapes; any
violation fails the extraction (E-AI-FAILED).
https://platform.claude.com/docs/en/build-with-claude/structured-outputs
"""

from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, model_validator
from pydantic.alias_generators import to_camel

Weekday = Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


class _AiModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        validate_by_alias=True,
        validate_by_name=True,
        serialize_by_alias=True,
        extra="forbid",
    )


def _in_range(value: int | None, low: int, high: int) -> bool:
    return value is not None and low <= value <= high


class DueExpression(_AiModel):
    type: Literal["days_after", "weekday", "month_end", "date", "ambiguous"]
    days: int | None
    week_offset: int | None
    weekday: Weekday | None
    month_offset: int | None
    month: int | None
    day: int | None

    @model_validator(mode="after")
    def _fields_match_type(self) -> Self:
        used = {
            "days_after": {"days"},
            "weekday": {"week_offset", "weekday"},
            "month_end": {"month_offset"},
            "date": {"month", "day"},
            "ambiguous": set(),
        }[self.type]
        unused = {"days", "week_offset", "weekday", "month_offset", "month", "day"} - used
        valid = (
            all(getattr(self, name) is None for name in unused)
            and {
                "days_after": _in_range(self.days, 1, 60),
                "weekday": _in_range(self.week_offset, 0, 4) and self.weekday is not None,
                "month_end": _in_range(self.month_offset, 0, 2),
                "date": _in_range(self.month, 1, 12) and _in_range(self.day, 1, 31),
                "ambiguous": True,
            }[self.type]
        )
        if not valid:
            raise ValueError(f"due expression of type {self.type} has invalid fields")
        return self


class ExtractedItem(_AiModel):
    kind: Literal["decision", "todo", "open"]
    content: str
    assignee_mention: str | None
    accepting_speaker: str | None
    due: DueExpression | None

    @model_validator(mode="after")
    def _only_todos_have_assignee_and_due(self) -> Self:
        if self.kind != "todo" and (
            self.assignee_mention is not None
            or self.accepting_speaker is not None
            or self.due is not None
        ):
            raise ValueError(f"{self.kind} items carry no assignee or due")
        return self


class ExtractionResult(_AiModel):
    items: list[ExtractedItem]
