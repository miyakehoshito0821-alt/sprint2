"""05 §0.2 仮パスワード: 16 characters made by `secrets`, from the 57 upper- and lower-case letters
and digits that remain when 0 O 1 l I, which are easy to misread, are left out (R-02-2, Q8).
The value is returned once and kept only as a hash (R-23-2, N-08)."""

import secrets
import string

ALPHABET = "".join(c for c in string.ascii_letters + string.digits if c not in "0O1lI")
LENGTH = 16


def generate() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(LENGTH))
