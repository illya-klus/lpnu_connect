"""Tests for production-readiness features: health probes, sanitization,
password reset flow, request-ID propagation."""

from __future__ import annotations

import uuid

import httpx
import pytest
import pytest_asyncio
from asgi_lifespan import LifespanManager  # type: ignore

from app.main import app

pytestmark = pytest.mark.asyncio(loop_scope="session")

API = "/api/v1"
STRONG_PWD = "Secret123!"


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


def _email(label: str) -> str:
    return f"{label}-{uuid.uuid4().hex[:8]}@e2e.lpnu.ua"


async def _register(c: httpx.AsyncClient) -> dict:
    email = _email("u")
    r = await c.post(
        f"{API}/auth/register",
        json={
            "email": email,
            "password": STRONG_PWD,
            "name": "Tester",
            "faculty": "ІКТА",
            "course": 2,
            "group": "KI-21",
        },
    )
    assert r.status_code == 201, r.text
    return {"email": email, "uid": r.json()["uid"]}


# ── Health ────────────────────────────────────────────────────────────────────


async def test_health_liveness(http_client: httpx.AsyncClient):
    r = await http_client.get("/health/live")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


async def test_health_readiness(http_client: httpx.AsyncClient):
    r = await http_client.get("/health/ready")
    assert r.status_code == 200
    assert r.json()["db"] == "ok"


# ── Request ID propagation ────────────────────────────────────────────────────


async def test_request_id_returned(http_client: httpx.AsyncClient):
    r = await http_client.get("/health/live")
    assert "X-Request-ID" in r.headers
    assert len(r.headers["X-Request-ID"]) >= 8


async def test_request_id_echoed_back(http_client: httpx.AsyncClient):
    custom = "trace-" + uuid.uuid4().hex
    r = await http_client.get("/health/live", headers={"X-Request-ID": custom})
    assert r.headers["X-Request-ID"] == custom


# ── Input sanitization ────────────────────────────────────────────────────────


async def test_post_text_html_stripped(http_client: httpx.AsyncClient):
    user = await _register(http_client)
    r = await http_client.post(
        f"{API}/auth/login",
        json={"email": user["email"], "password": STRONG_PWD},
    )
    tok = r.json()["access_token"]
    h = {"Authorization": f"Bearer {tok}"}

    payload = "Hello <script>alert('xss')</script>world <b>bold</b>"
    r = await http_client.post(
        f"{API}/posts", headers=h, json={"text": payload, "scope": "global"}
    )
    assert r.status_code == 201, r.text
    stored = r.json()["text"]
    # script and tags must be gone
    assert "<script>" not in stored
    assert "alert(" not in stored
    assert "<b>" not in stored
    assert "Hello" in stored and "world" in stored


async def test_comment_text_sanitized(http_client: httpx.AsyncClient):
    user = await _register(http_client)
    tok = (await http_client.post(
        f"{API}/auth/login",
        json={"email": user["email"], "password": STRONG_PWD},
    )).json()["access_token"]
    h = {"Authorization": f"Bearer {tok}"}

    r = await http_client.post(
        f"{API}/posts", headers=h, json={"text": "ok", "scope": "global"}
    )
    pid = r.json()["id"]

    r = await http_client.post(
        f"{API}/posts/{pid}/comments",
        headers=h,
        json={"text": "<img src=x onerror=alert(1)>danger"},
    )
    assert r.status_code == 201
    assert "<img" not in r.json()["text"]
    assert "danger" in r.json()["text"]


# ── Password reset flow ───────────────────────────────────────────────────────


async def test_password_reset_silently_accepts_unknown_email(http_client: httpx.AsyncClient):
    r = await http_client.post(
        f"{API}/auth/password-reset/request",
        json={"email": "nobody@example.com"},
    )
    # Always 202 — we never leak whether the email is registered.
    assert r.status_code == 202


async def test_password_reset_full_flow(http_client: httpx.AsyncClient):
    from app.core.security.auth import create_password_reset_token

    user = await _register(http_client)
    new_password = "Newpass456!"

    # Trigger a request (returns 202 regardless)
    r = await http_client.post(
        f"{API}/auth/password-reset/request",
        json={"email": user["email"]},
    )
    assert r.status_code == 202

    # We don't have the email — we mint the token directly to test the confirm path.
    token = create_password_reset_token(user["email"])
    r = await http_client.post(
        f"{API}/auth/password-reset/confirm",
        json={"token": token, "new_password": new_password},
    )
    assert r.status_code == 200, r.text

    # Old password no longer works
    r = await http_client.post(
        f"{API}/auth/login",
        json={"email": user["email"], "password": STRONG_PWD},
    )
    assert r.status_code == 401

    # New password works
    r = await http_client.post(
        f"{API}/auth/login",
        json={"email": user["email"], "password": new_password},
    )
    assert r.status_code == 200


async def test_password_reset_rejects_invalid_token(http_client: httpx.AsyncClient):
    r = await http_client.post(
        f"{API}/auth/password-reset/confirm",
        json={"token": "not-a-real-token-just-random-bytes-here", "new_password": "Newpass456!"},
    )
    assert r.status_code == 401


async def test_password_reset_rejects_weak_password(http_client: httpx.AsyncClient):
    r = await http_client.post(
        f"{API}/auth/password-reset/confirm",
        json={"token": "x" * 50, "new_password": "weak"},
    )
    assert r.status_code == 422
