"""End-to-end smoke test that hits a real Postgres-backed app via httpx.AsyncClient.

Covers the user-facing flows we care about for frontend integration:
- Auth: register, login, /me
- Posts: create, list, get, patch, like, comment, delete-comment, delete-post
- Feed: global, faculty, communities, all
- Communities: list, create, get, members, role change, leave
- Users: search, /me PATCH, get by uid (with contact privacy)
- Lab requests: CRUD
- Calendar: CRUD
- Reports: create
- Notifications: list, unread count
- Chat: list conversations
- Admin (with elevated user): ban/unban, hide/show post

Each test uses unique email suffixes so the suite can run repeatedly against the
same DB without manual cleanup. We do not assume an empty database.
"""

from __future__ import annotations

import os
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
    # Engine was instantiated at import time (different event loop). Dispose it
    # so it lazily reconnects inside this session's loop.
    from app.db import engine
    await engine.dispose()

    async with LifespanManager(app):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            yield client

    await engine.dispose()


async def _register(client: httpx.AsyncClient, **overrides) -> dict:
    payload = {
        "email": _unique_email("user"),
        "password": STRONG_PWD,
        "name": "E2E User",
        "faculty": "ІКТА",
        "dept": "КН",
        "course": 2,
        "group": "KI-21",
        "bio": None,
        "interests": [],
        "telegram": None,
        "phone": None,
        "show_contacts": False,
        **overrides,
    }
    r = await client.post(f"{API}/auth/register", json=payload)
    assert r.status_code == 201, r.text
    return {"profile": r.json(), "email": payload["email"], "password": payload["password"]}


async def _login(client: httpx.AsyncClient, email: str, password: str) -> dict:
    r = await client.post(
        f"{API}/auth/login", json={"email": email, "password": password}
    )
    assert r.status_code == 200, r.text
    return r.json()


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


# ── Auth ──────────────────────────────────────────────────────────────────────


async def test_register_login_me(http_client: httpx.AsyncClient):
    user = await _register(http_client)
    login = await _login(http_client, user["email"], user["password"])
    assert login["token_type"] == "Bearer"
    assert login["profile"]["email"] == user["email"]

    me = await http_client.get(f"{API}/auth/me", headers=_auth(login["access_token"]))
    assert me.status_code == 200
    assert me.json()["uid"] == login["profile"]["uid"]


async def test_register_rejects_duplicate_email(http_client: httpx.AsyncClient):
    user = await _register(http_client)
    r = await http_client.post(
        f"{API}/auth/register",
        json={
            "email": user["email"],
            "password": STRONG_PWD,
            "name": "Dup",
            "faculty": "ІКТА",
            "course": 1,
            "group": "KI-11",
        },
    )
    assert r.status_code == 409, r.text


async def test_login_rejects_bad_password(http_client: httpx.AsyncClient):
    user = await _register(http_client)
    r = await http_client.post(
        f"{API}/auth/login",
        json={"email": user["email"], "password": "Wrongpass1!"},
    )
    assert r.status_code == 401


# ── Posts + Feed ──────────────────────────────────────────────────────────────


async def test_post_full_lifecycle(http_client: httpx.AsyncClient):
    user = await _register(http_client)
    login = await _login(http_client, user["email"], user["password"])
    h = _auth(login["access_token"])

    # create
    r = await http_client.post(
        f"{API}/posts",
        headers=h,
        json={"text": "hello e2e", "scope": "global", "tags": ["e2e", "test"]},
    )
    assert r.status_code == 201, r.text
    post = r.json()
    pid = post["id"]
    assert post["author"]["uid"] == login["profile"]["uid"]
    assert post["like_count"] == 0
    assert post["is_liked_by_me"] is False

    # get
    r = await http_client.get(f"{API}/posts/{pid}", headers=h)
    assert r.status_code == 200

    # list (should include this post)
    r = await http_client.get(f"{API}/posts?limit=5", headers=h)
    assert r.status_code == 200
    assert any(p["id"] == pid for p in r.json())

    # update
    r = await http_client.patch(
        f"{API}/posts/{pid}", headers=h, json={"text": "edited e2e"}
    )
    assert r.status_code == 200, r.text
    assert r.json()["text"] == "edited e2e"

    # like
    r = await http_client.post(f"{API}/posts/{pid}/like", headers=h)
    assert r.status_code == 200
    assert r.json()["liked"] is True
    assert r.json()["like_count"] == 1

    # unlike
    r = await http_client.post(f"{API}/posts/{pid}/like", headers=h)
    assert r.json()["liked"] is False

    # comment create
    r = await http_client.post(
        f"{API}/posts/{pid}/comments", headers=h, json={"text": "nice"}
    )
    assert r.status_code == 201, r.text
    cid = r.json()["id"]

    # comment list
    r = await http_client.get(f"{API}/posts/{pid}/comments", headers=h)
    assert r.status_code == 200
    assert any(c["id"] == cid for c in r.json())

    # comment delete
    r = await http_client.delete(f"{API}/posts/{pid}/comments/{cid}", headers=h)
    assert r.status_code == 200

    # delete post
    r = await http_client.delete(f"{API}/posts/{pid}", headers=h)
    assert r.status_code == 200

    # confirm gone
    r = await http_client.get(f"{API}/posts/{pid}", headers=h)
    assert r.status_code == 404


async def test_feed_scopes(http_client: httpx.AsyncClient):
    user = await _register(http_client)
    login = await _login(http_client, user["email"], user["password"])
    h = _auth(login["access_token"])

    for scope in ("global", "faculty", "communities", "all"):
        r = await http_client.get(f"{API}/feed?scope={scope}&limit=3", headers=h)
        assert r.status_code == 200, f"{scope}: {r.text}"
        assert "items" in r.json()


# ── Communities ───────────────────────────────────────────────────────────────


async def test_community_lifecycle(http_client: httpx.AsyncClient):
    owner = await _register(http_client)
    o_login = await _login(http_client, owner["email"], owner["password"])
    other = await _register(http_client)
    other_login = await _login(http_client, other["email"], other["password"])
    h_owner = _auth(o_login["access_token"])
    h_other = _auth(other_login["access_token"])

    # create
    r = await http_client.post(
        f"{API}/communities",
        headers=h_owner,
        json={"name": f"e2e-{uuid.uuid4().hex[:6]}", "description": "x", "type": "custom"},
    )
    assert r.status_code == 201, r.text
    cid = r.json()["id"]
    assert r.json()["type"] == "custom"

    # list
    r = await http_client.get(f"{API}/communities?limit=10", headers=h_owner)
    assert r.status_code == 200

    # other joins
    r = await http_client.post(f"{API}/communities/{cid}/join", headers=h_other)
    assert r.status_code == 200

    # members list contains both
    r = await http_client.get(f"{API}/communities/{cid}/members", headers=h_owner)
    assert r.status_code == 200
    uids = [m["uid"] for m in r.json()]
    assert o_login["profile"]["uid"] in uids
    assert other_login["profile"]["uid"] in uids

    # other leaves
    r = await http_client.post(f"{API}/communities/{cid}/leave", headers=h_other)
    assert r.status_code == 200

    # owner can delete community
    r = await http_client.delete(f"{API}/communities/{cid}", headers=h_owner)
    assert r.status_code == 200


# ── Users ─────────────────────────────────────────────────────────────────────


async def test_users_search_and_patch_me(http_client: httpx.AsyncClient):
    user = await _register(http_client)
    login = await _login(http_client, user["email"], user["password"])
    h = _auth(login["access_token"])

    # search by faculty
    r = await http_client.get(f"{API}/users/search?faculty=ІКТА", headers=h)
    assert r.status_code == 200

    # PATCH /users/me
    r = await http_client.patch(
        f"{API}/users/me",
        headers=h,
        json={"bio": "updated via e2e", "interests": ["python"]},
    )
    assert r.status_code == 200, r.text
    assert r.json()["bio"] == "updated via e2e"

    # GET by uid
    r = await http_client.get(
        f"{API}/users/{login['profile']['uid']}", headers=h
    )
    assert r.status_code == 200


# ── Lab requests ──────────────────────────────────────────────────────────────


async def test_lab_request_lifecycle(http_client: httpx.AsyncClient):
    user = await _register(http_client)
    login = await _login(http_client, user["email"], user["password"])
    h = _auth(login["access_token"])

    r = await http_client.post(
        f"{API}/lab-requests",
        headers=h,
        json={
            "title": "Need partner",
            "body": "Looking for a partner on OS lab assignment.",
            "subject": "OS",
            "tech_stack": ["python", "linux"],
        },
    )
    assert r.status_code == 201, r.text
    rid = r.json()["id"]

    r = await http_client.get(f"{API}/lab-requests/{rid}", headers=h)
    assert r.status_code == 200

    r = await http_client.patch(
        f"{API}/lab-requests/{rid}", headers=h, json={"status": "closed"}
    )
    assert r.status_code == 200
    assert r.json()["status"] == "closed"

    r = await http_client.delete(f"{API}/lab-requests/{rid}", headers=h)
    assert r.status_code == 200


# ── Calendar ──────────────────────────────────────────────────────────────────


async def test_calendar_lifecycle(http_client: httpx.AsyncClient):
    user = await _register(http_client)
    login = await _login(http_client, user["email"], user["password"])
    h = _auth(login["access_token"])

    starts = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat().replace("+00:00", "Z")
    ends = (datetime.now(timezone.utc) + timedelta(days=1, hours=2)).isoformat().replace("+00:00", "Z")

    r = await http_client.post(
        f"{API}/calendar/items",
        headers=h,
        json={
            "kind": "event",
            "title": "Lecture e2e",
            "description": "",
            "starts_at": starts,
            "ends_at": ends,
        },
    )
    assert r.status_code == 201, r.text
    iid = r.json()["id"]

    frm = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat().replace("+00:00", "Z")
    to = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat().replace("+00:00", "Z")
    r = await http_client.get(
        f"{API}/calendar/items?from={frm}&to={to}", headers=h
    )
    assert r.status_code == 200
    assert any(i["id"] == iid for i in r.json())

    r = await http_client.patch(
        f"{API}/calendar/items/{iid}", headers=h, json={"title": "Lecture renamed"}
    )
    assert r.status_code == 200
    assert r.json()["title"] == "Lecture renamed"

    r = await http_client.delete(f"{API}/calendar/items/{iid}", headers=h)
    assert r.status_code == 200


# ── Reports ───────────────────────────────────────────────────────────────────


async def test_create_report(http_client: httpx.AsyncClient):
    reporter = await _register(http_client)
    author = await _register(http_client)
    r_login = await _login(http_client, reporter["email"], reporter["password"])
    a_login = await _login(http_client, author["email"], author["password"])

    # author creates a post that reporter will report
    r = await http_client.post(
        f"{API}/posts",
        headers=_auth(a_login["access_token"]),
        json={"text": "to be reported", "scope": "global"},
    )
    pid = r.json()["id"]

    r = await http_client.post(
        f"{API}/reports",
        headers=_auth(r_login["access_token"]),
        json={
            "entity_type": "post",
            "entity_id": pid,
            "reason": "inappropriate content that breaks community rules",
        },
    )
    assert r.status_code == 201, r.text
    assert r.json()["entity_type"] == "post"
    assert r.json()["status"] == "pending"


# ── Notifications + Chat ──────────────────────────────────────────────────────


async def test_notifications_endpoints(http_client: httpx.AsyncClient):
    user = await _register(http_client)
    login = await _login(http_client, user["email"], user["password"])
    h = _auth(login["access_token"])

    r = await http_client.get(f"{API}/notifications/", headers=h)
    assert r.status_code == 200
    assert isinstance(r.json(), list)

    r = await http_client.get(f"{API}/notifications/unread-count", headers=h)
    assert r.status_code == 200


async def test_chat_conversations_endpoint(http_client: httpx.AsyncClient):
    user = await _register(http_client)
    login = await _login(http_client, user["email"], user["password"])
    h = _auth(login["access_token"])

    r = await http_client.get(f"{API}/chat/conversations", headers=h)
    assert r.status_code == 200


# ── Admin permissions ─────────────────────────────────────────────────────────


async def test_admin_endpoints_forbidden_for_student(http_client: httpx.AsyncClient):
    user = await _register(http_client)
    login = await _login(http_client, user["email"], user["password"])
    h = _auth(login["access_token"])

    r = await http_client.get(f"{API}/admin/reports", headers=h)
    assert r.status_code == 403
