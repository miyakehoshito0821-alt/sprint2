"""Row counts for the end-to-end tests that check the database (07 TC-06-08). Run by e2e/:

    DATABASE_NAME=minutes_todo_e2e uv run python -m tests.e2e_rows sessions candidates

prints {"sessions": {"draft": 1, "confirmed": 2}, "candidates": 0} as JSON: sessions by status,
every other table as a count. It only reads, only the tables below, and only a database whose name
ends in "_e2e".
"""

import json
import sys

from sqlalchemy import create_engine, text

from app.config import get_settings

TABLES = ("sessions", "candidates", "items", "excluded_candidates")


def main(argv: list[str] | None = None) -> int:
    tables = sys.argv[1:] if argv is None else argv
    settings = get_settings()
    if not settings.database_name.endswith("_e2e"):
        print(f"refusing to read {settings.database_name!r}: not an e2e database", file=sys.stderr)
        return 2
    unknown = [t for t in tables if t not in TABLES]
    if unknown or not tables:
        print(f"tables must be some of {', '.join(TABLES)}; got {tables}", file=sys.stderr)
        return 2
    engine = create_engine(settings.database_url)
    counts: dict[str, object] = {}
    with engine.connect() as connection:
        for table in tables:
            if table == "sessions":
                rows = connection.execute(
                    text("SELECT status, count(*) FROM sessions GROUP BY status")
                )
                counts[table] = {status: n for status, n in rows}
            else:
                counts[table] = connection.execute(text(f"SELECT count(*) FROM {table}")).scalar()
    engine.dispose()
    print(json.dumps(counts))
    return 0


if __name__ == "__main__":
    sys.exit(main())
