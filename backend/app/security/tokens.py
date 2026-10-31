"""The session JWT (05 §0.2): HS256, carrying only `sid` (T-03.id), `sub` (T-01.id) and `exp`.
https://pyjwt.readthedocs.io/en/stable/usage.html

`exp` is checked against the injected clock (app/clock.py), not by PyJWT against the real time,
so tests can fix the time.
"""

import datetime
import uuid
from dataclasses import dataclass

import jwt

from app.config import get_settings

ALGORITHM = "HS256"
LIFETIME = datetime.timedelta(days=7)

# HS256 keys shorter than 32 bytes are refused rather than warned about (RFC 7518 §3.2).
_jwt = jwt.PyJWT(options={"enforce_minimum_key_length": True})


@dataclass(frozen=True)
class TokenClaims:
    sid: uuid.UUID
    sub: uuid.UUID


class InvalidToken(Exception):
    """Bad signature, malformed, missing claims or expired."""


def _key() -> str:
    key = get_settings().jwt_secret_key
    if not key:
        raise RuntimeError("JWT_SECRET_KEY is not set")
    return key


def issue_token(claims: TokenClaims, now: datetime.datetime) -> str:
    payload = {"sid": str(claims.sid), "sub": str(claims.sub), "exp": now + LIFETIME}
    return _jwt.encode(payload, _key(), algorithm=ALGORITHM)


def read_token(token: str, now: datetime.datetime | None) -> TokenClaims:
    """Checks the signature, and `exp` unless `now` is None (API-02 only checks the signature)."""
    try:
        payload = _jwt.decode(
            token,
            _key(),
            algorithms=[ALGORITHM],
            options={"verify_exp": False, "require": ["sid", "sub", "exp"]},
        )
        claims = TokenClaims(sid=uuid.UUID(payload["sid"]), sub=uuid.UUID(payload["sub"]))
        expires = datetime.datetime.fromtimestamp(int(payload["exp"]), datetime.UTC)
    except (jwt.InvalidTokenError, ValueError, TypeError) as exc:
        raise InvalidToken from exc
    if now is not None and expires <= now:
        raise InvalidToken
    return claims
