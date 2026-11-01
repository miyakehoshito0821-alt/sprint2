"""07 TC-N-08 / TC-02-03 (N-08, AC-02-3): the credentials the app generates during the tests are
written down, so that CI can search the repository and the test output for them and find none.

`recording(app)` wraps the app for the test client: it watches each HTTP response (the ASGI
`http.response.start` and `http.response.body` events, https://asgi.readthedocs.io/en/latest/
specs/www.html) and writes down every session token it sets (Set-Cookie `session`) and every
temporary password it returns (API-27, API-30 `temporaryPassword`). Only when N08_RECORD_DIR is
set (CI points it at a directory under RUNNER_TEMP, see .github/workflows/ci.yml); otherwise
nothing is written. The fixed fictional passwords the tests themselves hold are not generated
values and are not written down.
"""

import json
import os
from http.cookies import SimpleCookie
from pathlib import Path
from typing import Any

from app.security.cookies import SESSION_COOKIE

RECORD_DIR = "N08_RECORD_DIR"

Asgi = Any


def record(kind: str, value: str) -> None:
    """Appends `value` to <N08_RECORD_DIR>/<kind>.txt, one value per line."""
    directory = os.environ.get(RECORD_DIR)
    if not directory or not value:
        return
    with (Path(directory) / f"{kind}.txt").open("a", encoding="utf-8") as file:
        file.write(value + "\n")


def _session_token(set_cookie: bytes) -> str:
    cookie: SimpleCookie = SimpleCookie()
    cookie.load(set_cookie.decode("latin-1"))
    morsel = cookie.get(SESSION_COOKIE)
    return morsel.value if morsel is not None else ""


def recording(app: Asgi) -> Asgi:
    async def wrapped(scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope["type"] != "http":
            await app(scope, receive, send)
            return
        body = bytearray()

        async def watch(message: dict[str, Any]) -> None:
            if message["type"] == "http.response.start":
                for name, value in message.get("headers", []):
                    if bytes(name).lower() == b"set-cookie":
                        record("tokens", _session_token(bytes(value)))
            elif message["type"] == "http.response.body":
                body.extend(message.get("body", b""))
                if not message.get("more_body", False) and b'"temporaryPassword"' in body:
                    record("passwords", json.loads(bytes(body))["temporaryPassword"])
            await send(message)

        await app(scope, receive, watch)

    return wrapped
