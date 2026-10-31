"""Dependencies shared by the routers."""

import uuid
from dataclasses import dataclass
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


@dataclass(frozen=True)
class Login:
    user: User
    session_id: uuid.UUID


def logged_in(
    request: Request,
    response: Response,
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
    token: Annotated[str | None, Cookie(alias="session", include_in_schema=False)] = None,
) -> Login:
    """05 §0.2: the logged-in user. Slides the login state and re-issues the cookie. Lets through
    users who still have to change their password: only API-03 and API-04 use it directly."""
    now = clock()
    user, claims = authenticate(session, token, now)
    request.state.user_id = str(user.id)
    set_session_cookie(response, issue_token(claims, now))
    return Login(user=user, session_id=claims.sid)


def current_user(login: Annotated[Login, Depends(logged_in)]) -> User:
    """Every protected operation except API-02/03/04: a user still on a temporary password gets
    403 E-PASSWORD-CHANGE-REQUIRED (05 §0.2, R-03-3)."""
    if login.user.must_change_password:
        raise ApiError(403, "E-PASSWORD-CHANGE-REQUIRED", "the password must be changed first")
    return login.user


def pm_or_admin(user: Annotated[User, Depends(current_user)]) -> User:
    """05 §0.3 役割の判定: 「PM・管理者」 operations (R-05-1)."""
    if not (user.is_pm or user.is_admin):
        raise ApiError(403, "E-FORBIDDEN", "forbidden")
    return user


def admin(user: Annotated[User, Depends(current_user)]) -> User:
    """05 §0.3 役割の判定: 「管理者」 operations (N-07)."""
    if not user.is_admin:
        raise ApiError(403, "E-FORBIDDEN", "forbidden")
    return user
