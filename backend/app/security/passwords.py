"""Password hashing (05 §0.2, N-06): Argon2 through pwdlib. Plain passwords are never stored.
https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/
"""

from pwdlib import PasswordHash

_hasher = PasswordHash.recommended()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    return _hasher.verify(password, password_hash)
