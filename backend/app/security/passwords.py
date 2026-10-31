"""Password hashing (05 §0.2, N-06): Argon2 through pwdlib. Plain passwords are never stored.
https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/
"""

from pwdlib import PasswordHash
from pwdlib.exceptions import UnknownHashError

_hasher = PasswordHash.recommended()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _hasher.verify(password, password_hash)
    except UnknownHashError:
        # Not a hash at all (the unusable placeholder of tests/seed.py): it never matches.
        return False


_dummy_hash: str | None = None


def spend_verify_time(password: str) -> None:
    """API-01 step 2: for an unknown address, take as long as a real check would."""
    global _dummy_hash
    if _dummy_hash is None:
        _dummy_hash = _hasher.hash("dummy-password-never-matches")
    _hasher.verify(password, _dummy_hash)
