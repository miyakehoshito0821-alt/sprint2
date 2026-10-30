"""SEED-BASE (07 §0.4): the users every integration case starts from."""

from sqlalchemy import Connection, text

from tests.seed import SeedBase


def test_each_case_starts_without_users(db: Connection) -> None:
    assert db.execute(text("SELECT count(*) FROM users")).scalar_one() == 0


def test_seed_base_users(db: Connection, seed: SeedBase) -> None:
    rows = db.execute(
        text(
            "SELECT id, name, is_pm, is_admin, is_active, must_change_password"
            " FROM users ORDER BY name"
        )
    ).all()
    assert len(rows) == 8
    by_name = {row.name: row for row in rows}
    assert by_name["田中 大輔"].id == seed.users["U1"]
    assert [row.name for row in rows if row.is_pm] == ["田中 大輔"]
    assert [row.name for row in rows if row.is_admin] == ["伊藤 翔"]
    assert all(row.is_active and not row.must_change_password for row in rows)


def test_seed_base_call_names_follow_the_roster(db: Connection, seed: SeedBase) -> None:
    def call_names(user: str) -> set[str]:
        result = db.execute(
            text("SELECT call_name FROM user_call_names WHERE user_id = :u"),
            {"u": seed.users[user]},
        )
        return set(result.scalars())

    assert call_names("U5") == {"山本さん", "ヤマちゃん"}
    assert "佐藤さん" in call_names("U2") & call_names("U3")
