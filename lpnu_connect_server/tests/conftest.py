"""
Test fixtures and overrides.

`client` / `admin_client`  : TestClient with auth + DB mocked (for unit-style API tests).
E2E tests (tests/integration/test_e2e.py) use the real DB via httpx.AsyncClient.

Rate limiting is disabled globally during tests to allow back-to-back requests.
"""
import asyncio
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from app.core.security.auth import CurrentUser, get_current_user
from app.db import get_db
from app.shared.types import Role

# Disable slowapi rate limits across the whole test session — otherwise an E2E
# suite that registers/logs in a few times per test hits 5/minute and fails.
from app.main import limiter as _global_limiter
from app.modules.auth.api import limiter as _auth_limiter

_global_limiter.enabled = False
_auth_limiter.enabled = False

# ── Fake users ─────────────────────────────────────────────────────────────────

STUDENT_USER = CurrentUser(uid="student_uid", email="student@lpnu.ua", role=Role.STUDENT)
ADMIN_USER = CurrentUser(uid="admin_uid", email="admin@lpnu.ua", role=Role.ADMIN)
MOD_USER = CurrentUser(uid="mod_uid", email="mod@lpnu.ua", role=Role.MODERATOR)


def make_mock_db() -> MagicMock:
    return MagicMock()


# ── Fixtures ───────────────────────────────────────────────────────────────────


@pytest.fixture()
def mock_db():
    return make_mock_db()


@pytest.fixture()
def client(mock_db):
    """TestClient authenticated as a student user."""
    from app.main import app

    app.dependency_overrides[get_current_user] = lambda: STUDENT_USER
    app.dependency_overrides[get_db] = lambda: mock_db

    yield TestClient(app)

    app.dependency_overrides.clear()


@pytest.fixture()
def admin_client(mock_db):
    """TestClient authenticated as an admin user."""
    from app.main import app

    app.dependency_overrides[get_current_user] = lambda: ADMIN_USER
    app.dependency_overrides[get_db] = lambda: mock_db

    yield TestClient(app)

    app.dependency_overrides.clear()


# Session-scoped loop is configured via pyproject.toml
# (asyncio_default_fixture_loop_scope = "session"). This lets the asyncpg engine
# created at app import time stay valid across multiple async tests.
