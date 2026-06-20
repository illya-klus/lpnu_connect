from __future__ import annotations

from unittest.mock import AsyncMock

from fastapi.testclient import TestClient

from app.core.exceptions import ConflictError
from app.main import app
from app.modules.auth.api import _get_service


def test_register_endpoint_returns_created_profile():
    service = AsyncMock()
    service.register.return_value = {
        "uid": "uid1",
        "email": "ivan@lpnu.ua",
        "name": "Іван Петренко",
        "faculty": "ІКТА",
        "dept": None,
        "course": 2,
        "group": "КН-21",
        "bio": None,
        "interests": [],
        "avatar_url": None,
        "role": "student",
        "show_contacts": False,
        "telegram": None,
        "phone": None,
        "created_at": None,
    }
    app.dependency_overrides[_get_service] = lambda: service

    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/auth/register",
                json={
                    "email": "ivan@lpnu.ua",
                    "password": "Secret123!",
                    "name": "Іван Петренко",
                    "faculty": "ІКТА",
                    "course": 2,
                    "group": "КН-21",
                },
            )
    finally:
        app.dependency_overrides.pop(_get_service, None)

    assert response.status_code == 201
    assert response.json()["uid"] == "uid1"
    service.register.assert_awaited_once()


def test_register_endpoint_returns_conflict_for_duplicate_email():
    service = AsyncMock()
    service.register.side_effect = ConflictError("User with this email already exists")
    app.dependency_overrides[_get_service] = lambda: service

    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/auth/register",
                json={
                    "email": "ivan@lpnu.ua",
                    "password": "Secret123!",
                    "name": "Іван Петренко",
                    "faculty": "ІКТА",
                    "course": 2,
                    "group": "КН-21",
                },
            )
    finally:
        app.dependency_overrides.pop(_get_service, None)

    assert response.status_code == 409
    assert response.json()["detail"] == "User with this email already exists"
    service.register.assert_awaited_once()


def test_login_endpoint_returns_tokens_and_profile():
    service = AsyncMock()
    service.login.return_value = {
        "access_token": "access-token",
        "expires_in": 3600,
        "token_type": "Bearer",
        "profile": {
            "uid": "uid1",
            "email": "ivan@lpnu.ua",
            "name": "Іван Петренко",
            "faculty": "ІКТА",
            "dept": None,
            "course": 2,
            "group": "КН-21",
            "bio": None,
            "interests": [],
            "avatar_url": None,
            "role": "student",
            "show_contacts": False,
            "telegram": None,
            "phone": None,
            "created_at": None,
        },
    }
    app.dependency_overrides[_get_service] = lambda: service

    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/auth/login",
                json={
                    "email": "ivan@lpnu.ua",
                    "password": "Secret123!",
                },
            )
    finally:
        app.dependency_overrides.pop(_get_service, None)

    assert response.status_code == 200
    data = response.json()
    assert data["access_token"] == "access-token"
    assert data["profile"]["uid"] == "uid1"
    service.login.assert_awaited_once()
