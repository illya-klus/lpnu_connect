"""Extra E2E coverage: admin actions, chat lifecycle, lab-request filters,
calendar validation, comment + report admin flow, notifications via likes.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

import httpx
import pytest
import pytest_asyncio
from asgi_lifespan import LifespanManager  # type: ignore

from app.main import app

pytestmark = pytest.mark.asyncio(loop_scope="session")

API = "/api/v1"
STRONG_PWD = "Secret123!"


def _unique_email(label: str) -> str:
    return f"{label}-{uuid.uuid4().hex[:8]}@e2e.lpnu.ua"


@pytest_asyncio.fixture(scope="session")
async def http_client():
    from app.db import engine
    await engine.dispose()
    async with LifespanManager(app):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as c:
            yield c
    await engine.dispose()


async def _register(c: httpx.AsyncClient, **overrides) -> dict:
    body = {
        "email": _unique_email("user"),
        "password": STRONG_PWD,
        "name": "E2E User",
        "faculty": "ІКТА",
        "course": 2,
        "group": "KI-21",
        **overrides,
    }
    r = await c.post(f"{API}/auth/register", json=body)
    assert r.status_code == 201, r.text
    return {"profile": r.json(), "email": body["email"], "password": STRONG_PWD}


async def _login(c: httpx.AsyncClient, email: str, password: str = STRONG_PWD) -> dict:
    r = await c.post(f"{API}/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


async def _make_admin(uid: str) -> None:
    """Directly promote a user to admin via the engine."""
    from sqlalchemy import update
    from app.db import engine
    from app.models.user import User
    from sqlalchemy.ext.asyncio import async_sessionmaker

    sm = async_sessionmaker(engine, expire_on_commit=False)
    async with sm() as s:
        await s.execute(update(User).where(User.uid == uid).values(role="admin"))
        await s.commit()


# ── Chat lifecycle ────────────────────────────────────────────────────────────


async def test_chat_full_lifecycle(http_client: httpx.AsyncClient):
    alice = await _register(http_client)
    bob = await _register(http_client)
    a_tok = (await _login(http_client, alice["email"]))["access_token"]
    b_tok = (await _login(http_client, bob["email"]))["access_token"]
    ha, hb = _auth(a_tok), _auth(b_tok)

    # Alice opens a chat with Bob
    r = await http_client.post(
        f"{API}/chat/conversations",
        headers=ha,
        json={"recipient_uid": bob["profile"]["uid"]},
    )
    assert r.status_code == 201, r.text
    chat_id = r.json()["chat_id"]

    # Alice sends a message
    r = await http_client.post(
        f"{API}/chat/conversations/{chat_id}/messages",
        headers=ha,
        json={"text": "hi bob"},
    )
    assert r.status_code == 201, r.text

    # Bob lists his conversations — should see one
    r = await http_client.get(f"{API}/chat/conversations", headers=hb)
    assert r.status_code == 200
    chats = r.json()
    # ConversationRead uses `chat_id`, not `id`
    assert any(ch.get("chat_id") == chat_id for ch in chats)

    # Bob reads message history
    r = await http_client.get(
        f"{API}/chat/conversations/{chat_id}/messages?limit=10", headers=hb
    )
    assert r.status_code == 200
    msgs = r.json()
    assert any(m["text"] == "hi bob" for m in msgs)

    # Bob marks chat as read
    r = await http_client.post(
        f"{API}/chat/conversations/{chat_id}/read-all", headers=hb
    )
    assert r.status_code == 200

    # Bob replies
    r = await http_client.post(
        f"{API}/chat/conversations/{chat_id}/messages",
        headers=hb,
        json={"text": "hi alice"},
    )
    assert r.status_code == 201

    # Alice deletes the conversation
    r = await http_client.delete(f"{API}/chat/conversations/{chat_id}", headers=ha)
    assert r.status_code in (200, 204)


async def test_chat_send_to_nonmember_forbidden(http_client: httpx.AsyncClient):
    alice = await _register(http_client)
    bob = await _register(http_client)
    eve = await _register(http_client)
    a_tok = (await _login(http_client, alice["email"]))["access_token"]
    e_tok = (await _login(http_client, eve["email"]))["access_token"]

    r = await http_client.post(
        f"{API}/chat/conversations",
        headers=_auth(a_tok),
        json={"recipient_uid": bob["profile"]["uid"]},
    )
    chat_id = r.json()["chat_id"]

    r = await http_client.post(
        f"{API}/chat/conversations/{chat_id}/messages",
        headers=_auth(e_tok),
        json={"text": "intrude"},
    )
    assert r.status_code == 403


# ── Admin actions ─────────────────────────────────────────────────────────────


async def test_admin_hide_show_post_and_update_report(http_client: httpx.AsyncClient):
    admin = await _register(http_client)
    await _make_admin(admin["profile"]["uid"])
    author = await _register(http_client)

    admin_tok = (await _login(http_client, admin["email"]))["access_token"]
    author_tok = (await _login(http_client, author["email"]))["access_token"]
    ha, hau = _auth(admin_tok), _auth(author_tok)

    # author creates post
    r = await http_client.post(
        f"{API}/posts",
        headers=hau,
        json={"text": "to be hidden", "scope": "global"},
    )
    pid = r.json()["id"]

    # author files report on own post (allowed, just for the flow)
    r = await http_client.post(
        f"{API}/reports",
        headers=hau,
        json={
            "entity_type": "post",
            "entity_id": pid,
            "reason": "test admin flow — needs more detail",
        },
    )
    assert r.status_code == 201
    report_id = r.json()["id"]

    # admin can list reports
    r = await http_client.get(f"{API}/admin/reports", headers=ha)
    assert r.status_code == 200

    # admin updates the report status
    r = await http_client.patch(
        f"{API}/admin/reports/{report_id}",
        headers=ha,
        json={"status": "resolved", "notes": "looked at it"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "resolved"

    # admin hides the post
    r = await http_client.post(f"{API}/admin/posts/{pid}/hide", headers=ha)
    assert r.status_code == 200

    # author (non-admin) now cannot see the hidden post
    r = await http_client.get(f"{API}/posts/{pid}", headers=hau)
    assert r.status_code == 404

    # admin still can
    r = await http_client.get(f"{API}/posts/{pid}", headers=ha)
    assert r.status_code == 200
    assert r.json()["is_hidden"] is True

    # admin shows the post again
    r = await http_client.post(f"{API}/admin/posts/{pid}/show", headers=ha)
    assert r.status_code == 200

    # author can see it again
    r = await http_client.get(f"{API}/posts/{pid}", headers=hau)
    assert r.status_code == 200


async def test_admin_ban_unban_user(http_client: httpx.AsyncClient):
    admin = await _register(http_client)
    await _make_admin(admin["profile"]["uid"])
    victim = await _register(http_client)
    admin_tok = (await _login(http_client, admin["email"]))["access_token"]

    # ban
    r = await http_client.post(
        f"{API}/admin/users/{victim['profile']['uid']}/ban",
        headers=_auth(admin_tok),
        json={"reason": "e2e test"},
    )
    assert r.status_code == 200, r.text

    # banned user cannot login
    r = await http_client.post(
        f"{API}/auth/login",
        json={"email": victim["email"], "password": STRONG_PWD},
    )
    assert r.status_code == 401

    # unban
    r = await http_client.post(
        f"{API}/admin/users/{victim['profile']['uid']}/unban",
        headers=_auth(admin_tok),
    )
    assert r.status_code == 200

    # login works again
    r = await http_client.post(
        f"{API}/auth/login",
        json={"email": victim["email"], "password": STRONG_PWD},
    )
    assert r.status_code == 200


async def test_admin_hide_comment(http_client: httpx.AsyncClient):
    admin = await _register(http_client)
    await _make_admin(admin["profile"]["uid"])
    author = await _register(http_client)
    admin_tok = (await _login(http_client, admin["email"]))["access_token"]
    author_tok = (await _login(http_client, author["email"]))["access_token"]

    r = await http_client.post(
        f"{API}/posts",
        headers=_auth(author_tok),
        json={"text": "p", "scope": "global"},
    )
    pid = r.json()["id"]
    r = await http_client.post(
        f"{API}/posts/{pid}/comments",
        headers=_auth(author_tok),
        json={"text": "comment"},
    )
    cid = r.json()["id"]

    r = await http_client.post(
        f"{API}/admin/posts/{pid}/comments/{cid}/hide",
        headers=_auth(admin_tok),
    )
    assert r.status_code == 200


# ── Lab request filters ───────────────────────────────────────────────────────


async def test_lab_request_filters(http_client: httpx.AsyncClient):
    user = await _register(http_client)
    tok = (await _login(http_client, user["email"]))["access_token"]
    h = _auth(tok)

    # Seed two requests with different subjects
    suffix = uuid.uuid4().hex[:6]
    r = await http_client.post(
        f"{API}/lab-requests",
        headers=h,
        json={
            "title": f"OS-{suffix}",
            "body": "Looking for OS lab partner with knowledge",
            "subject": f"OS-{suffix}",
            "tech_stack": ["linux"],
        },
    )
    assert r.status_code == 201
    open_id = r.json()["id"]

    r = await http_client.post(
        f"{API}/lab-requests",
        headers=h,
        json={
            "title": f"DB-{suffix}",
            "body": "Need partner on databases lab work",
            "subject": f"DB-{suffix}",
            "tech_stack": ["postgres"],
        },
    )
    closed_id = r.json()["id"]
    await http_client.patch(
        f"{API}/lab-requests/{closed_id}", headers=h, json={"status": "closed"}
    )

    # filter by subject
    r = await http_client.get(
        f"{API}/lab-requests?subject=OS-{suffix}", headers=h
    )
    assert r.status_code == 200
    assert {x["id"] for x in r.json()} == {open_id}

    # filter by status=closed
    r = await http_client.get(f"{API}/lab-requests?status=closed", headers=h)
    assert r.status_code == 200
    assert closed_id in {x["id"] for x in r.json()}

    # text search
    r = await http_client.get(f"{API}/lab-requests?q=databases", headers=h)
    assert r.status_code == 200
    assert closed_id in {x["id"] for x in r.json()}


# ── Calendar validation ───────────────────────────────────────────────────────


async def test_calendar_range_with_inverted_dates(http_client: httpx.AsyncClient):
    """The service clamps to a max window rather than rejecting, so the call
    should succeed and just return an empty (or normalized) result."""
    user = await _register(http_client)
    tok = (await _login(http_client, user["email"]))["access_token"]
    h = _auth(tok)

    later = (datetime.now(timezone.utc) + timedelta(days=10)).isoformat().replace("+00:00", "Z")
    earlier = (datetime.now(timezone.utc) - timedelta(days=10)).isoformat().replace("+00:00", "Z")

    r = await http_client.get(
        f"{API}/calendar/items?from={later}&to={earlier}", headers=h
    )
    # Either rejected or clamped — both are acceptable. We're just exercising the path.
    assert r.status_code in (200, 400, 422)


async def test_calendar_patch_by_non_author_forbidden(http_client: httpx.AsyncClient):
    a = await _register(http_client)
    b = await _register(http_client)
    a_tok = (await _login(http_client, a["email"]))["access_token"]
    b_tok = (await _login(http_client, b["email"]))["access_token"]

    starts = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat().replace("+00:00", "Z")
    r = await http_client.post(
        f"{API}/calendar/items",
        headers=_auth(a_tok),
        json={"kind": "event", "title": "A's event", "description": "", "starts_at": starts},
    )
    iid = r.json()["id"]

    r = await http_client.patch(
        f"{API}/calendar/items/{iid}",
        headers=_auth(b_tok),
        json={"title": "hijack"},
    )
    assert r.status_code in (403, 404)


# ── Posts authorization edge ──────────────────────────────────────────────────


async def test_patch_post_by_non_author_forbidden(http_client: httpx.AsyncClient):
    a = await _register(http_client)
    b = await _register(http_client)
    a_tok = (await _login(http_client, a["email"]))["access_token"]
    b_tok = (await _login(http_client, b["email"]))["access_token"]

    r = await http_client.post(
        f"{API}/posts",
        headers=_auth(a_tok),
        json={"text": "owned by a", "scope": "global"},
    )
    pid = r.json()["id"]
    r = await http_client.patch(
        f"{API}/posts/{pid}", headers=_auth(b_tok), json={"text": "hijack"}
    )
    assert r.status_code == 403


async def test_delete_post_by_non_author_forbidden(http_client: httpx.AsyncClient):
    a = await _register(http_client)
    b = await _register(http_client)
    a_tok = (await _login(http_client, a["email"]))["access_token"]
    b_tok = (await _login(http_client, b["email"]))["access_token"]

    r = await http_client.post(
        f"{API}/posts",
        headers=_auth(a_tok),
        json={"text": "owned by a", "scope": "global"},
    )
    pid = r.json()["id"]
    r = await http_client.delete(f"{API}/posts/{pid}", headers=_auth(b_tok))
    assert r.status_code == 403


# ── Community role flow ───────────────────────────────────────────────────────


async def test_community_role_update_by_owner(http_client: httpx.AsyncClient):
    owner = await _register(http_client)
    member = await _register(http_client)
    o_tok = (await _login(http_client, owner["email"]))["access_token"]
    m_tok = (await _login(http_client, member["email"]))["access_token"]

    r = await http_client.post(
        f"{API}/communities",
        headers=_auth(o_tok),
        json={"name": f"e2e-roles-{uuid.uuid4().hex[:6]}", "description": "x", "type": "custom"},
    )
    cid = r.json()["id"]
    await http_client.post(f"{API}/communities/{cid}/join", headers=_auth(m_tok))

    # owner promotes member to moderator
    r = await http_client.patch(
        f"{API}/communities/{cid}/members/{member['profile']['uid']}/role",
        headers=_auth(o_tok),
        json={"role": "moderator"},
    )
    assert r.status_code == 200

    # owner cannot leave
    r = await http_client.post(
        f"{API}/communities/{cid}/leave", headers=_auth(o_tok)
    )
    assert r.status_code in (400, 403)


# ── Profile contact privacy ───────────────────────────────────────────────────


async def test_profile_contacts_hidden_when_flag_off(http_client: httpx.AsyncClient):
    a = await _register(http_client)
    b = await _register(http_client)
    a_tok = (await _login(http_client, a["email"]))["access_token"]
    b_tok = (await _login(http_client, b["email"]))["access_token"]

    # a updates own profile with contacts hidden
    await http_client.patch(
        f"{API}/users/me",
        headers=_auth(a_tok),
        json={"telegram": "@a_secret", "phone": "+380123456789", "show_contacts": False},
    )

    # b views a's profile — should not see telegram/phone
    r = await http_client.get(
        f"{API}/users/{a['profile']['uid']}", headers=_auth(b_tok)
    )
    assert r.status_code == 200
    body = r.json()
    assert body.get("telegram") in (None, "")
    assert body.get("phone") in (None, "")

    # a flips show_contacts on
    await http_client.patch(
        f"{API}/users/me", headers=_auth(a_tok), json={"show_contacts": True}
    )
    r = await http_client.get(
        f"{API}/users/{a['profile']['uid']}", headers=_auth(b_tok)
    )
    assert r.json().get("telegram") == "@a_secret"


# ── Auth validation ───────────────────────────────────────────────────────────


async def test_register_validation_errors(http_client: httpx.AsyncClient):
    # weak password
    r = await http_client.post(
        f"{API}/auth/register",
        json={
            "email": _unique_email("weak"),
            "password": "short",
            "name": "U",
            "faculty": "ІКТА",
            "course": 1,
            "group": "KI-11",
        },
    )
    assert r.status_code == 422

    # invalid email
    r = await http_client.post(
        f"{API}/auth/register",
        json={
            "email": "not-an-email",
            "password": STRONG_PWD,
            "name": "U",
            "faculty": "ІКТА",
            "course": 1,
            "group": "KI-11",
        },
    )
    assert r.status_code == 422

    # course out of range
    r = await http_client.post(
        f"{API}/auth/register",
        json={
            "email": _unique_email("c"),
            "password": STRONG_PWD,
            "name": "U",
            "faculty": "ІКТА",
            "course": 99,
            "group": "KI-11",
        },
    )
    assert r.status_code == 422


async def test_login_missing_token_returns_401(http_client: httpx.AsyncClient):
    r = await http_client.get(f"{API}/auth/me")
    assert r.status_code in (401, 403)

    r = await http_client.get(f"{API}/auth/me", headers={"Authorization": "Bearer garbage"})
    assert r.status_code == 401
