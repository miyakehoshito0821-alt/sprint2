"""Dependencies shared by the routers."""

from typing import Annotated

from fastapi import Header

from app.api.errors import ApiError


def require_csrf_header(
    x_requested_with: Annotated[str | None, Header(include_in_schema=False)] = None,
) -> None:
    """05 §0.4: every write needs `X-Requested-With: fetch`; checked before the body is used."""
    if x_requested_with != "fetch":
        raise ApiError(403, "E-CSRF", "missing X-Requested-With header")
