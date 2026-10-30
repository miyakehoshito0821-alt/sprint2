"""Calls OpenAI to extract candidates (05 §5, §5.1). Used by API-17 (task 18).

Outcomes:
- ExtractionResult on success
- AiDisabled when no API key is set (05 §0.6 E-AI-DISABLED; the key is not registered until
  02 §6 #5 allows sending raw text, 06 §4)
- AiTimeout when the call does not finish within 115 seconds (E-AI-TIMEOUT)
- AiFailed for every other failure: SDK errors, a refusal, an incomplete output, or an output
  that is missing or fails validation (E-AI-FAILED)
No retries: the user tries again from the screen (05 §5.1).
"""

import datetime
from typing import Any

import openai
from pydantic import ValidationError

from app.ai.prompt import build_input
from app.ai.schema import ExtractionResult

MODEL = "gpt-6-luna"
TIMEOUT_SECONDS = 115


class AiDisabled(Exception):
    pass


class AiTimeout(Exception):
    pass


class AiFailed(Exception):
    pass


def _has_refusal(response: Any) -> bool:
    return any(
        part.type == "refusal"
        for output in response.output
        if output.type == "message"
        for part in output.content
    )


def extract_candidates(
    held_on: datetime.date,
    raw_text: str,
    *,
    api_key: str = "",
    client: Any = None,
) -> ExtractionResult:
    """`client` replaces the OpenAI client in tests; anything with `responses.parse(**kwargs)`."""
    if client is None:
        if not api_key:
            raise AiDisabled("OPENAI_API_KEY is not set")
        client = openai.OpenAI(api_key=api_key, timeout=TIMEOUT_SECONDS, max_retries=0)
    try:
        response = client.responses.parse(
            model=MODEL,
            input=build_input(held_on, raw_text),
            text_format=ExtractionResult,
            store=False,
        )
    except openai.APITimeoutError as exc:
        raise AiTimeout("the AI service did not answer in time") from exc
    except (openai.APIError, ValidationError) as exc:
        raise AiFailed(type(exc).__name__) from exc
    if response.status != "completed":
        raise AiFailed(f"response status {response.status}")
    if _has_refusal(response):
        raise AiFailed("the model refused")
    parsed = response.output_parsed
    if not isinstance(parsed, ExtractionResult):
        raise AiFailed("no parsed output")
    return parsed
