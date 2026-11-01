"""Every operation against every role (07 TC-N-07, N-07; 05 §1 の権限の列, §2.30 の E-FORBIDDEN
の行). Four people call each operation on M3: U2 (a member in M3), U1 (a PM in M3), U6 (the system
administrator, not in M3) and U4 (a member not in M3). What 05 §1 allows answers 2xx and what it
does not answers 403 E-FORBIDDEN. API-01 and API-34 need no login and are left out. Passwords are
fictional test values (N-08).
"""

import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, text

from tests.api_client import (
    FETCH,
    As,
    candidate,
    confirm,
    confirm_draft,
    create_draft,
    save_candidates,
    todo,
)
from tests.integration.test_extract import Ai
from tests.integration.test_extract import extract as call_extract
from tests.seed import SeedBase

PEOPLE = ["U2", "U1", "U6", "U4"]

# 05 §1 の権限の列 → who among PEOPLE it lets in (M3 holds U1, U2, U3 and U8)
LETS_IN = {
    "ログイン": {"U2", "U1", "U6", "U4"},
    "参加者": {"U2", "U1"},
    "PM・管理者": {"U1", "U6"},  # a PM in the meeting, the administrator in any
    "管理者": {"U6"},
}


@dataclass
class World:
    seed: SeedBase
    meeting: uuid.UUID  # M3
    confirmed: str  # session B, confirmed by U1
    draft: str  # session D, a draft by U1
    item: uuid.UUID  # ToDo X in B, U2's
    me: str  # the caller, U1〜U8


Call = Callable[[TestClient, World], httpx2.Response]


def users(w: World, *keys: str) -> list[str]:
    return [str(w.seed.users[k]) for k in keys]


# 05 §1: API-ID → (権限, the call with a valid input). The draft-changing calls each use D, the
# administrator's calls U7, so each passes every check but the role.
OPERATIONS: dict[str, tuple[str, Call]] = {
    "API-02": ("ログイン", lambda c, w: c.post("/api/v1/auth/logout", headers=FETCH)),
    "API-03": ("ログイン", lambda c, w: c.get("/api/v1/me")),
    "API-04": (
        "ログイン",
        lambda c, w: c.put(
            "/api/v1/me/password",
            json={
                "currentPassword": f"test-only-password-{w.me}",
                "newPassword": "test-only-new-password",
            },
            headers=FETCH,
        ),
    ),
    "API-05": ("ログイン", lambda c, w: c.get("/api/v1/users")),
    "API-06": ("ログイン", lambda c, w: c.get("/api/v1/meetings")),
    "API-07": ("参加者", lambda c, w: c.get(f"/api/v1/meetings/{w.meeting}")),
    "API-08": (
        "PM・管理者",
        lambda c, w: c.post(
            "/api/v1/meetings",
            json={"name": "権限の確認", "participantIds": users(w, "U1")},
            headers=FETCH,
        ),
    ),
    "API-09": (
        "PM・管理者",
        lambda c, w: c.put(
            f"/api/v1/meetings/{w.meeting}/participants",
            json={"participantIds": users(w, "U1", "U2", "U3", "U8")},
            headers=FETCH,
        ),
    ),
    "API-10": (
        "PM・管理者",
        lambda c, w: c.post(f"/api/v1/meetings/{w.meeting}/end", headers=FETCH),
    ),
    "API-11": ("管理者", lambda c, w: c.get("/api/v1/admin/meetings")),
    "API-12": ("参加者", lambda c, w: c.get(f"/api/v1/meetings/{w.meeting}/sessions")),
    "API-13": ("参加者", lambda c, w: c.get(f"/api/v1/sessions/{w.confirmed}")),
    "API-14": ("参加者", lambda c, w: create_draft(c, w.meeting)),
    "API-15": ("ログイン", lambda c, w: c.get("/api/v1/settings/ai-extraction")),
    "API-16": (
        "管理者",
        lambda c, w: c.put("/api/v1/settings/ai-extraction", json={"enabled": True}, headers=FETCH),
    ),
    "API-17": ("参加者", lambda c, w: call_extract(c, w.meeting)),
    "API-18": ("参加者", lambda c, w: save_candidates(c, w.draft, [candidate()])),
    "API-19": ("参加者", lambda c, w: c.delete(f"/api/v1/sessions/{w.draft}", headers=FETCH)),
    "API-20": ("参加者", lambda c, w: confirm(c, w.meeting, [candidate()], held_on="2026-10-21")),
    "API-21": ("参加者", lambda c, w: c.get(f"/api/v1/sessions/{w.confirmed}/excluded-candidates")),
    "API-22": ("参加者", lambda c, w: c.get(f"/api/v1/meetings/{w.meeting}/items")),
    "API-23": ("参加者", lambda c, w: c.get(f"/api/v1/sessions/{w.confirmed}/items")),
    "API-24": ("ログイン", lambda c, w: c.get("/api/v1/me/todos")),
    "API-25": (
        "参加者",
        lambda c, w: c.patch(f"/api/v1/items/{w.item}", json={"progress": "doing"}, headers=FETCH),
    ),
    "API-26": ("ログイン", lambda c, w: c.get("/api/v1/search", params={"q": "見積もり"})),
    "API-27": (
        "管理者",
        lambda c, w: c.post(
            "/api/v1/admin/users",
            json={"name": "小林 優", "email": "kobayashi@example.com", "callNames": []},
            headers=FETCH,
        ),
    ),
    "API-28": (
        "管理者",
        lambda c, w: c.put(
            f"/api/v1/admin/users/{w.seed.users['U7']}/active",
            json={"active": False},
            headers=FETCH,
        ),
    ),
    "API-29": (
        "管理者",
        lambda c, w: c.put(
            f"/api/v1/admin/users/{w.seed.users['U7']}/roles",
            json={"isPm": True, "isAdmin": False},
            headers=FETCH,
        ),
    ),
    "API-30": (
        "管理者",
        lambda c, w: c.post(
            f"/api/v1/admin/users/{w.seed.users['U7']}/temporary-password", headers=FETCH
        ),
    ),
    "API-31": (
        "管理者",
        lambda c, w: c.put(
            f"/api/v1/admin/users/{w.seed.users['U7']}/call-names",
            json={"callNames": ["中村さん", "ミサキさん"]},
            headers=FETCH,
        ),
    ),
    "API-32": ("管理者", lambda c, w: c.get("/api/v1/admin/users")),
    "API-33": ("参加者", lambda c, w: confirm_draft(c, w.draft, [candidate()])),
}


@pytest.fixture
def ai(client: TestClient, db: Connection) -> Iterator[Ai]:
    """API-17 needs AI extraction on (T-04) to answer 2xx: a fake key and SDK (test_extract.py).
    The client fixture clears the override afterwards."""
    db.execute(text("UPDATE system_settings SET ai_extraction_enabled = true"))
    yield Ai()


def world(as_: As, db: Connection, seed: SeedBase, me: str) -> World:
    m3 = seed.meetings["M3"]
    owner = as_("U1")
    confirmed = str(uuid.uuid4())
    assert confirm(owner, m3, [todo(seed.users["U2"], "X")], sessionId=confirmed).status_code == 201
    draft = str(uuid.uuid4())
    assert create_draft(owner, m3, held_on="2026-10-22", sessionId=draft).status_code == 201
    item = db.execute(text("SELECT id FROM items WHERE content = 'X'")).scalar_one()
    return World(seed, m3, confirmed, draft, item, me)


def test_the_table_covers_every_operation_but_login_and_health() -> None:
    # 05 §1 has API-01〜API-34; the two that need no login are not in the table
    expected = {f"API-{n:02d}" for n in range(1, 35)} - {"API-01", "API-34"}
    assert set(OPERATIONS) == expected


@pytest.mark.parametrize("person", PEOPLE)
@pytest.mark.parametrize("api", sorted(OPERATIONS))
def test_each_role_is_let_in_as_05_says(
    as_: As, db: Connection, seed: SeedBase, ai: Ai, api: str, person: str
) -> None:
    # TC-N-07 (N-07): allowed is 2xx, refused is 403 E-FORBIDDEN, operation by operation
    permission, call = OPERATIONS[api]
    w = world(as_, db, seed, person)

    response = call(as_(person), w)

    if person in LETS_IN[permission]:
        assert 200 <= response.status_code < 300, (api, person, response.text)
    else:
        assert response.status_code == 403, (api, person, response.text)
        assert response.json()["error"]["code"] == "E-FORBIDDEN", (api, person)
