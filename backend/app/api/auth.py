"""API-01 ログイン, API-02 ログアウト, API-03 自分の情報の取得 (docs/design/05-api-ipo.md)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Response
from pydantic import Field
from sqlalchemy.orm import Session

from app.api.deps import Login, logged_in, require_csrf_header
from app.clock import Clock, get_clock
from app.db import get_session
from app.models import User
from app.schemas.base import ApiModel, RequiredStr, TrimmedStr
from app.security.cookies import clear_session_cookie, set_session_cookie
from app.security.tokens import issue_token
from app.services.auth import (
    change_password,
    claims_for,
    delete_ended_sessions,
    login,
    logout,
)

router = APIRouter(prefix="/api/v1")


class Me(ApiModel):
    id: uuid.UUID
    name: str
    email: str
    is_pm: bool
    is_admin: bool
    must_change_password: bool

    @classmethod
    def of(cls, user: User) -> Me:
        return cls(
            id=user.id,
            name=user.name,
            email=user.email,
            is_pm=user.is_pm,
            is_admin=user.is_admin,
            must_change_password=user.must_change_password,
        )


class MeResponse(ApiModel):
    user: Me


class LoginRequest(ApiModel):
    # The format is not checked: a wrong address is E-LOGIN-FAILED (API-01).
    email: Annotated[TrimmedStr, Field(max_length=254)]
    password: Annotated[RequiredStr, Field(max_length=256)]


@router.post(
    "/auth/login",
    operation_id="login",
    dependencies=[Depends(require_csrf_header)],
    responses={
        401: {"description": "E-LOGIN-FAILED"},
        403: {"description": "E-CSRF"},
        429: {"description": "E-LOGIN-LOCKED"},
    },
)
def post_login(
    body: LoginRequest,
    response: Response,
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> MeResponse:
    now = clock()
    user, auth_session = login(session, body.email, body.password, now)
    me = Me.of(user)
    set_session_cookie(response, issue_token(claims_for(auth_session), now))
    delete_ended_sessions(session, now)  # JOB-01
    return MeResponse(user=me)


@router.post(
    "/auth/logout",
    operation_id="logout",
    status_code=204,
    dependencies=[Depends(require_csrf_header)],
    responses={403: {"description": "E-CSRF"}},
)
def post_logout(
    response: Response,
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
    token: Annotated[str | None, Cookie(alias="session", include_in_schema=False)] = None,
) -> None:
    logout(session, token, clock())
    clear_session_cookie(response)


@router.get("/me", operation_id="getUser", responses={401: {"description": "E-UNAUTHORIZED"}})
def get_me(login: Annotated[Login, Depends(logged_in)]) -> MeResponse:
    return MeResponse(user=Me.of(login.user))


class PasswordChange(ApiModel):
    current_password: Annotated[RequiredStr, Field(max_length=256)]
    # R-03-1: 12 characters or more, any kind of characters (N-06)
    new_password: Annotated[RequiredStr, Field(min_length=12, max_length=256)]


@router.put(
    "/me/password",
    operation_id="changePassword",
    dependencies=[Depends(require_csrf_header)],
    responses={401: {"description": "E-UNAUTHORIZED"}, 403: {"description": "E-CSRF"}},
)
def put_password(
    body: PasswordChange,
    login: Annotated[Login, Depends(logged_in)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> MeResponse:
    change_password(
        session, login.user, login.session_id, body.current_password, body.new_password, clock()
    )
    return MeResponse(user=Me.of(login.user))
