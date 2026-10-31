"""The session cookie (05 §0.2): `session`, HttpOnly; SameSite=Lax; Path=/api, Max-Age 7 days.
`Secure` follows COOKIE_SECURE.
"""

from starlette.responses import Response

from app.config import get_settings
from app.security.tokens import LIFETIME

SESSION_COOKIE = "session"
_PATH = "/api"


def set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=int(LIFETIME.total_seconds()),
        path=_PATH,
        secure=get_settings().cookie_secure,
        httponly=True,
        samesite="lax",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(
        SESSION_COOKIE,
        path=_PATH,
        secure=get_settings().cookie_secure,
        httponly=True,
        samesite="lax",
    )
