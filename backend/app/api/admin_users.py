"""API-28 利用者の有効・無効, API-32 管理用の利用者一覧 (docs/design/05-api-ipo.md). The Scope 2
operations on users (API-27, API-29〜API-31) and API-32's callNames are added with Scope 2
(05 §0.1)."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Path
from sqlalchemy.orm import Session

from app.api.deps import admin, require_csrf_header
from app.clock import Clock, get_clock
from app.db import get_session
from app.models import User
from app.schemas.base import ApiModel
from app.services import admin_users as service

router = APIRouter(prefix="/api/v1/admin")

FORBIDDEN: dict[int | str, dict[str, Any]] = {403: {"description": "E-FORBIDDEN"}}


class AdminUser(ApiModel):
    """mustChangePassword is S-11's 「有効（初回ログイン前）」 (03); added to 05 in task 24."""

    id: uuid.UUID
    name: str
    email: str
    is_pm: bool
    is_admin: bool
    is_active: bool
    must_change_password: bool

    @classmethod
    def of(cls, user: User) -> AdminUser:
        return cls(
            id=user.id,
            name=user.name,
            email=user.email,
            is_pm=user.is_pm,
            is_admin=user.is_admin,
            is_active=user.is_active,
            must_change_password=user.must_change_password,
        )


class AdminUsersResponse(ApiModel):
    users: list[AdminUser]


class ActiveUpdate(ApiModel):
    active: bool


class AdminUserResponse(ApiModel):
    user: AdminUser


@router.get("/users", operation_id="adminListUsers", responses=FORBIDDEN)
def get_users(
    _: Annotated[User, Depends(admin)],
    session: Annotated[Session, Depends(get_session)],
) -> AdminUsersResponse:
    return AdminUsersResponse(users=[AdminUser.of(u) for u in service.list_users(session)])


@router.put(
    "/users/{userId}/active",
    operation_id="setUserActive",
    dependencies=[Depends(require_csrf_header)],
    responses={
        **FORBIDDEN,
        404: {"description": "E-NOT-FOUND"},
        409: {"description": "E-LAST-ADMIN"},
    },
)
def put_active(
    user_id: Annotated[uuid.UUID, Path(alias="userId")],
    body: ActiveUpdate,
    _: Annotated[User, Depends(admin)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> AdminUserResponse:
    return AdminUserResponse(
        user=AdminUser.of(service.set_active(session, user_id, body.active, clock()))
    )
