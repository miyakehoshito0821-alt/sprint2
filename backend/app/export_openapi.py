"""Write the OpenAPI document to backend/openapi.json (05 §0.1).

orval generates the frontend client from that file, and CI checks the committed file matches.
Run: `uv run python -m app.export_openapi`.
"""

import json
from pathlib import Path

from app.main import app

DEFAULT_PATH = Path(__file__).resolve().parent.parent / "openapi.json"


def write_openapi(path: Path = DEFAULT_PATH) -> None:
    text = json.dumps(app.openapi(), ensure_ascii=False, indent=2, sort_keys=True)
    path.write_text(text + "\n", encoding="utf-8")


if __name__ == "__main__":
    write_openapi()
