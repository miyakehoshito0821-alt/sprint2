"""API-27 利用者の追加, API-28 利用者の有効・無効, API-29 役割の付け外し,
API-30 仮パスワードの再発行, API-31 会議での呼ばれ方の変更, API-32 管理用の利用者一覧
(docs/design/05-api-ipo.md)."""

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Path
from sqlalchemy.orm import Session

from app.api.deps import admin, require_csrf_header
from app.clock import Clock, get_clock
from app.db import get_session
from app.models import User
from app.schemas.base import ApiModel
from app.schemas.users import AddUser, CallNamesUpdate, RolesUpdate
from app.services import admin_users as service

router = APIRouter(prefix="/api/v1/admin")

FORBIDDEN: dict[int | str, dict[str, Any]] = {403: {"description": "E-FORBIDDEN"}}


class AdminUser(ApiModel):
    """mustChangePassword is S-11's 「有効（初回ログイン前）」 (03); added to 05 in task 24.
    callNames are the user's T-02 rows in the order they were added (S-11.E-09)."""

    id: uuid.UUID
    name: str
    email: str
    is_pm: bool
    is_admin: bool
    is_active: bool
    must_change_password: bool
    call_names: list[str]

    @classmethod
    def of(cls, user: User, call_names: list[str]) -> AdminUser:
        return cls(
            id=user.id,
            name=user.name,
            email=user.email,
            is_pm=user.is_pm,
            is_admin=user.is_admin,
            is_active=user.is_active,
            must_change_password=user.must_change_password,
            call_names=call_names,
        )


def admin_user(session: Session, user: User) -> AdminUser:
    return AdminUser.of(user, service.call_names_of(session, [user.id]).get(user.id, []))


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
    users = service.list_users(session)
    names = service.call_names_of(session, [u.id for u in users])
    return AdminUsersResponse(users=[AdminUser.of(u, names.get(u.id, [])) for u in users])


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
        user=admin_user(session, service.set_active(session, user_id, body.active, clock()))
    )


class UserAdded(ApiModel):
    user: AdminUser
    temporary_password: str


UserId = Annotated[uuid.UUID, Path(alias="userId")]


@router.post(
    "/users",
    operation_id="addUser",
    status_code=201,
    dependencies=[Depends(require_csrf_header)],
    responses={**FORBIDDEN, 409: {"description": "E-EMAIL-TAKEN"}},
)
def post_user(
    body: AddUser,
    _: Annotated[User, Depends(admin)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> UserAdded:
    """API-27 (Scope 2): the temporary password is in this answer only (S-11.E-21)."""
    user, temporary_password = service.add_user(session, body, clock())
    return UserAdded(user=admin_user(session, user), temporary_password=temporary_password)


@router.put(
    "/users/{userId}/roles",
    operation_id="toggleRole",
    dependencies=[Depends(require_csrf_header)],
    responses={
        **FORBIDDEN,
        404: {"description": "E-NOT-FOUND"},
        409: {"description": "E-LAST-ADMIN"},
    },
)
def put_roles(
    user_id: UserId,
    body: RolesUpdate,
    _: Annotated[User, Depends(admin)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> AdminUserResponse:
    """API-29 (Scope 2)"""
    user = service.set_roles(session, user_id, body.is_pm, body.is_admin, clock())
    return AdminUserResponse(user=admin_user(session, user))


class PasswordReissued(ApiModel):
    temporary_password: str


@router.post(
    "/users/{userId}/temporary-password",
    operation_id="reissuePassword",
    dependencies=[Depends(require_csrf_header)],
    responses={
        **FORBIDDEN,
        404: {"description": "E-NOT-FOUND"},
        409: {"description": "E-USER-INACTIVE"},
    },
)
def post_temporary_password(
    user_id: UserId,
    _: Annotated[User, Depends(admin)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> PasswordReissued:
    """API-30 (Scope 2): the temporary password is in this answer only (S-11.E-21)."""
    return PasswordReissued(temporary_password=service.reissue_password(session, user_id, clock()))


@router.put(
    "/users/{userId}/call-names",
    operation_id="updateCallNames",
    dependencies=[Depends(require_csrf_header)],
    responses={**FORBIDDEN, 404: {"description": "E-NOT-FOUND"}},
)
def put_call_names(
    user_id: UserId,
    body: CallNamesUpdate,
    _: Annotated[User, Depends(admin)],
    session: Annotated[Session, Depends(get_session)],
    clock: Annotated[Clock, Depends(get_clock)],
) -> AdminUserResponse:
    """API-31 (Scope 2)"""
    user = service.set_call_names(session, user_id, body.call_names, clock())
    return AdminUserResponse(user=admin_user(session, user))
