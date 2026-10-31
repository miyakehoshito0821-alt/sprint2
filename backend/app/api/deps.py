"""Dependencies shared by the routers."""

from typing import Annotated

from fastapi import Cookie, Depends, Header, Request, Response
from sqlalchemy.orm import Session

from app.api.errors import ApiError
from app.clock import Clock, get_clock
from app.db import get_session
from app.models import User
from app.security.cookies import set_session_cookie
from app.security.tokens import issue_token
from app.services.auth import authenticate


def require_csrf_header(
    x_requested_with: Annotated[str | None, Header(include_in_schema=False)] = None,
) -> None:
    """05 §0.4: every write needs `X-Requested-With: fetch`; checked before the body is used."""
    if x_requested_with != "fetch":
        raise ApiError(403, "E-CSRF", "missing X-Requested-With header")


def current_user(
    request: Request,
    response: Response,
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
    token: Annotated[str | None, Cookie(alias="session", include_in_schema=False)] = None,
) -> User:
    """05 §0.2: the logged-in user. Slides the login state and re-issues the cookie. Users who
    still have to change their password pass here too (API-02, API-03, API-04 allow them)."""
    now = clock()
    user, claims = authenticate(session, token, now)
    request.state.user_id = str(user.id)
    set_session_cookie(response, issue_token(claims, now))
    return user
