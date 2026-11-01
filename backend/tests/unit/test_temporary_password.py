"""05 §0.2 仮パスワード (07 TC-U-18: R-02-1, R-23-2)."""

from app.security.temporary_password import ALPHABET, generate


def test_the_alphabet_is_57_easy_to_read_characters() -> None:
    assert len(ALPHABET) == 57
    assert set("0O1lI") & set(ALPHABET) == set()
    assert ALPHABET.isascii() and ALPHABET.isalnum()


def test_16_characters_from_the_alphabet_and_no_repeats_in_1000() -> None:
    made = [generate() for _ in range(1000)]

    assert all(len(p) == 16 and set(p) <= set(ALPHABET) for p in made)
    assert len(set(made)) == 1000
