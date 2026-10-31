"""API-01 ログイン, API-02 ログアウト, API-03 自分の情報の取得 (docs/design/05-api-ipo.md)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Response
from pydantic import Field
from sqlalchemy.orm import Session

from app.api.deps import current_user, require_csrf_header
from app.clock import Clock, get_clock
from app.db import get_session
from app.models import User
from app.schemas.base import ApiModel, RequiredStr, TrimmedStr
from app.security.cookies import clear_session_cookie, set_session_cookie
from app.security.tokens import issue_token
from app.services.auth import claims_for, delete_ended_sessions, login, logout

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
def get_me(user: Annotated[User, Depends(current_user)]) -> MeResponse:
    return MeResponse(user=Me.of(user))
