"""Calls the Anthropic Claude API to extract candidates (05 §5, §5.1, ADR-008). Used by API-17
(task 18).

Outcomes:
- ExtractionResult on success
- AiDisabled when no API key is set (05 §0.6 E-AI-DISABLED; production registers the key only
  through 06 §11's steps)
- AiTimeout when the call does not finish within 115 seconds (E-AI-TIMEOUT)
- AiFailed for every other failure: SDK errors, a stop reason other than end_turn (a refusal or a
  cut-off output, which may not match the schema), or an output that is missing or fails
  validation (E-AI-FAILED)
No retries: the user tries again from the screen (05 §5.1). The SDK retries twice by default, so
the client is built with max_retries=0.
https://platform.claude.com/docs/en/build-with-claude/structured-outputs
"""

import datetime
import functools
from collections.abc import Callable
from typing import Any

import anthropic
from pydantic import ValidationError

from app.ai.prompt import INSTRUCTIONS, build_user_message
from app.ai.schema import ExtractionResult
from app.config import get_settings

MODEL = "claude-haiku-5-5"
TIMEOUT_SECONDS = 115
# Room for up to 300 candidates (API-17 step 7) and the model's thinking, while staying a
# non-streaming request.
MAX_TOKENS = 16000


# Takes the meeting date and the raw text; tests replace it through `get_extractor`.
Extractor = Callable[[datetime.date, str], ExtractionResult]


class AiDisabled(Exception):
    pass


class AiTimeout(Exception):
    pass


class AiFailed(Exception):
    pass


def extract_candidates(
    held_on: datetime.date,
    raw_text: str,
    *,
    api_key: str = "",
    client: Any = None,
) -> ExtractionResult:
    """`client` replaces the Anthropic client in tests; anything with `messages.parse(**kwargs)`."""
    if client is None:
        if not api_key:
            raise AiDisabled("ANTHROPIC_API_KEY is not set")
        client = anthropic.Anthropic(api_key=api_key, timeout=TIMEOUT_SECONDS, max_retries=0)
    try:
        response = client.messages.parse(
            model=MODEL,
            max_tokens=MAX_TOKENS,
            system=INSTRUCTIONS,
            messages=[{"role": "user", "content": build_user_message(held_on, raw_text)}],
            output_format=ExtractionResult,
        )
    except anthropic.APITimeoutError as exc:
        raise AiTimeout("the AI service did not answer in time") from exc
    except (anthropic.APIError, ValidationError) as exc:
        raise AiFailed(type(exc).__name__) from exc
    if response.stop_reason != "end_turn":
        raise AiFailed(f"stop reason {response.stop_reason}")
    parsed = response.parsed_output
    if not isinstance(parsed, ExtractionResult):
        raise AiFailed("no parsed output")
    return parsed


def get_extractor() -> Extractor | None:
    """FastAPI dependency: the extraction call, or None when ANTHROPIC_API_KEY is not set
    (05 API-17 step 3)."""
    api_key = get_settings().anthropic_api_key
    if not api_key:
        return None
    return functools.partial(extract_candidates, api_key=api_key)
