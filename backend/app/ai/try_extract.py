"""Run one real extraction on a fictional sample, for the developer to see the Claude API path work.

    cd backend && ANTHROPIC_API_KEY=... uv run python -m app.ai.try_extract \\
        "../docs/samples/プロダクト定例_2026-09-22.txt" 2026-09-22

Only files under docs/samples/ (fictional data) are accepted: until production runs on HTTPS only
fictional data is handled (02 §6 #5's condition, ADR-008). Never run against production
(07 §4.2 TC-07-AI).
"""

import argparse
import datetime
import sys
from pathlib import Path

from app.ai.client import AiFailed, AiTimeout, extract_candidates
from app.config import get_settings

SAMPLES_DIR = Path(__file__).resolve().parents[3] / "docs" / "samples"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("sample", type=Path, help="a file under docs/samples/")
    parser.add_argument("held_on", type=datetime.date.fromisoformat, help="YYYY-MM-DD")
    args = parser.parse_args(argv)

    sample = args.sample.resolve()
    if not sample.is_relative_to(SAMPLES_DIR):
        print(f"docs/samples の架空のサンプルだけを使えます: {args.sample}", file=sys.stderr)
        return 2
    api_key = get_settings().anthropic_api_key
    if not api_key:
        message = "ANTHROPIC_API_KEY が設定されていません（キーなし）。呼び出しません。"
        print(message, file=sys.stderr)
        return 2

    try:
        result = extract_candidates(
            args.held_on, sample.read_text(encoding="utf-8"), api_key=api_key
        )
    except AiTimeout:
        print("時間切れ（E-AI-TIMEOUT）", file=sys.stderr)
        return 1
    except AiFailed as exc:
        print(f"失敗（E-AI-FAILED）: {exc}", file=sys.stderr)
        return 1
    print(result.model_dump_json(indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
