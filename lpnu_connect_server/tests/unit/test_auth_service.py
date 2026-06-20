"""Unit tests for AuthService."""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from sqlalchemy.exc import IntegrityError

from app.core.exceptions import ConflictError, NotFoundError, UnauthorizedError
from app.core.security.auth import hash_password
from app.modules.auth.repository import AuthRepository
from app.modules.auth.schemas import LoginRequest, ProfileCreate, RegisterRequest
from app.modules.auth.service import AuthService
from pydantic import ValidationError

PROFILE_DATA = ProfileCreate(
    name="Іван Петренко",
    faculty="ІКТА",
    course=2,
    group="КН-21",
)

REGISTER_DATA = RegisterRequest(
    email="ivan@lpnu.ua",
    password="Secret123!",
    name="Іван Петренко",
    faculty="ІКТА",
    course=2,
    group="КН-21",
)

LOGIN_DATA = LoginRequest(email="ivan@lpnu.ua", password="Secret123!")


def make_service(repo: MagicMock) -> AuthService:
    return AuthService(repo)


@pytest.mark.asyncio
async def test_login_returns_access_token_and_profile():
    user = SimpleNamespace(
        uid="uid1",
        email="ivan@lpnu.ua",
        password_hash=hash_password("Secret123!"),
        name="Іван Петренко",
        faculty="ІКТА",
        dept=None,
        course=2,
        group="КН-21",
        bio=None,
        interests=[],
        avatar_url=None,
        role="student",
        is_banned=False,
        show_contacts=False,
        telegram=None,
        phone=None,
        created_at=None,
    )
    repo = MagicMock(spec=AuthRepository)
    repo.get_by_email = AsyncMock(return_value=user)
    repo._to_dict.return_value = {"uid": "uid1", "email": "ivan@lpnu.ua"}
    service = make_service(repo)

    with patch(
        "app.modules.auth.service.create_access_token",
        return_value=("access-token", 3600),
    ):
        result = await service.login(LOGIN_DATA)

    assert result["access_token"] == "access-token"
    assert result["expires_in"] == 3600
    assert result["profile"]["uid"] == "uid1"


@pytest.mark.asyncio
async def test_login_rejects_unknown_email():
    repo = MagicMock(spec=AuthRepository)
    repo.get_by_email = AsyncMock(return_value=None)
    service = make_service(repo)

    with pytest.raises(UnauthorizedError):
        await service.login(LOGIN_DATA)


@pytest.mark.asyncio
async def test_login_rejects_wrong_password():
    user = SimpleNamespace(
        uid="uid1",
        email="ivan@lpnu.ua",
        password_hash=hash_password("correct-password"),
        is_banned=False,
    )
    repo = MagicMock(spec=AuthRepository)
    repo.get_by_email = AsyncMock(return_value=user)
    service = make_service(repo)

    with pytest.raises(UnauthorizedError):
        await service.login(LOGIN_DATA)


@pytest.mark.asyncio
async def test_register_creates_postgres_user_with_password_hash():
    repo = MagicMock(spec=AuthRepository)
    repo.email_exists = AsyncMock(return_value=False)
    repo.create_user = AsyncMock(
        return_value={
            "uid": "uid1",
            "email": "ivan@lpnu.ua",
            "name": "Іван Петренко",
            "faculty": "ІКТА",
            "course": 2,
            "group": "КН-21",
            "role": "student",
        }
    )
    service = make_service(repo)
    bg = MagicMock()

    result = await service.register(REGISTER_DATA, bg)

    payload = repo.create_user.await_args.args[0]
    assert payload["email"] == "ivan@lpnu.ua"
    assert payload["password_hash"] != "Secret123!"
    assert result["uid"] == "uid1"


@pytest.mark.asyncio
async def test_register_rejects_existing_local_email():
    repo = MagicMock(spec=AuthRepository)
    repo.email_exists = AsyncMock(return_value=True)
    service = make_service(repo)
    bg = MagicMock()

    with pytest.raises(ConflictError):
        await service.register(REGISTER_DATA, bg)

    repo.create_user.assert_not_called()


@pytest.mark.asyncio
async def test_create_user_rolls_back_and_raises_conflict_on_email_unique_violation():
    db = MagicMock()
    db.commit = AsyncMock(
        side_effect=IntegrityError(
            "INSERT INTO users",
            {},
            Exception(
                "duplicate key value violates unique constraint uq_users_email_lower"
            ),
        )
    )
    db.rollback = AsyncMock()
    db.refresh = AsyncMock()
    repo = AuthRepository(db)

    with pytest.raises(ConflictError):
        await repo.create_user(
            {
                "email": "Ivan@LPNU.ua ",
                "password_hash": "hash",
                "name": "Іван Петренко",
                "faculty": "ІКТА",
                "course": 2,
                "group": "КН-21",
            }
        )

    assert db.add.call_args.args[0].email == "ivan@lpnu.ua"
    db.rollback.assert_awaited_once()
    db.refresh.assert_not_called()


@pytest.mark.asyncio
async def test_create_profile_when_not_exists_raises():
    repo = MagicMock(spec=AuthRepository)
    repo.profile_exists = AsyncMock(return_value=False)
    service = make_service(repo)

    with pytest.raises(NotFoundError):
        await service.create_or_update_profile("uid1", "ivan@lpnu.ua", PROFILE_DATA)


@pytest.mark.asyncio
async def test_update_profile_when_exists():
    repo = MagicMock(spec=AuthRepository)
    repo.profile_exists = AsyncMock(return_value=True)
    repo.update_profile = AsyncMock(
        return_value={
            "uid": "uid1",
            "name": "Іван Петренко",
            "role": "student",
        }
    )
    service = make_service(repo)

    await service.create_or_update_profile("uid1", "ivan@lpnu.ua", PROFILE_DATA)
    repo.update_profile.assert_awaited_once()


@pytest.mark.asyncio
async def test_get_me_not_found():
    repo = MagicMock(spec=AuthRepository)
    repo.get_profile = AsyncMock(return_value=None)
    service = make_service(repo)

    with pytest.raises(NotFoundError):
        await service.get_me("nonexistent_uid")


@pytest.mark.asyncio
async def test_get_me_returns_profile():
    repo = MagicMock(spec=AuthRepository)
    repo.get_profile = AsyncMock(return_value={"uid": "uid1", "name": "Ivan"})
    service = make_service(repo)

    result = await service.get_me("uid1")
    assert result["name"] == "Ivan"


@pytest.mark.asyncio
async def test_login_rejects_banned_user():
    user = SimpleNamespace(
        uid="uid1",
        email="ivan@lpnu.ua",
        password_hash=hash_password("Secret123!"),
        is_banned=True, # Імітуємо бан
    )
    repo = MagicMock(spec=AuthRepository)
    repo.get_by_email = AsyncMock(return_value=user)
    service = make_service(repo)

    with pytest.raises(UnauthorizedError) as exc:
        await service.login(LOGIN_DATA)
    assert "banned" in str(exc.value).lower()


@pytest.mark.asyncio
async def test_login_is_case_insensitive():
    user = SimpleNamespace(
        uid="uid1",
        email="ivan@lpnu.ua", # В базі маленькими
        password_hash=hash_password("Secret123!"),
        is_banned=False,
    )
    repo = MagicMock(spec=AuthRepository)
    repo.get_by_email = AsyncMock(return_value=user)
    repo._to_dict.return_value = {"uid": "uid1", "email": "ivan@lpnu.ua"}
    service = make_service(repo)

    # Намагаємось зайти з великими літерами в email
    LOGIN_UPPER = LoginRequest(email="IVAN@LPNU.UA", password="Secret123!")
    
    with patch("app.modules.auth.service.create_access_token", return_value=("token", 3600)):
        result = await service.login(LOGIN_UPPER)

    assert result["profile"]["email"] == "ivan@lpnu.ua"

    repo.get_by_email.assert_called_once()

@pytest.mark.asyncio
async def test_register_with_empty_password():
    repo = MagicMock(spec=AuthRepository)
    service = make_service(repo)
    
    with pytest.raises(ValidationError):
        RegisterRequest(
            email="test@lpnu.ua",
            password="   ", # Лише пробіли — занадто коротко
            name="Test",
            faculty="IKTA",
            course=1,
            group="GR-1"
        )