from fastapi import BackgroundTasks

from app.core.exceptions import ConflictError, NotFoundError, UnauthorizedError
from app.core.security.auth import (
    create_access_token,
    create_password_reset_token,
    create_verification_token,
    hash_password,
    verify_email_token,
    verify_password,
    verify_password_reset_token,
)
from app.modules.auth.repository import AuthRepository
from app.modules.auth.schemas import (
    LoginRequest,
    ProfileCreate,
    ProfileUpdate,
    RegisterRequest,
)
from app.utils.email import send_password_reset_email, send_verification_email


class AuthService:
    def __init__(self, repo: AuthRepository):
        self.repo = repo

    async def login(self, data: LoginRequest) -> dict:
        user = await self.repo.get_by_email(data.email)
        if not user or not verify_password(data.password, user.password_hash):
            raise UnauthorizedError("Invalid email or password")
        if user.is_banned:
            raise UnauthorizedError("User account is banned")

        profile = self.repo._to_dict(user)
        access_token, expires_in = create_access_token(user.uid)

        return {
            "access_token": access_token,
            "expires_in": expires_in,
            "token_type": "Bearer",
            "profile": profile,
        }

    async def register(self, data: RegisterRequest, bg_tasks: BackgroundTasks) -> dict:
        if await self.repo.email_exists(data.email):
            raise ConflictError("User with this email already exists")

        payload = data.model_dump(exclude={"password"})
        payload["password_hash"] = hash_password(data.password)
        payload["is_verified"] = False  # За замовчуванням пошта не підтверджена
        
        user = await self.repo.create_user(payload)

        # Генеруємо токен і кидаємо відправку листа у фонову задачу
        token = create_verification_token(data.email)
        bg_tasks.add_task(send_verification_email, data.email, token)

        return user

    # НОВИЙ МЕТОД ДЛЯ ПІДТВЕРДЖЕННЯ ПОШТИ
    async def verify_email(self, token: str) -> None:
        try:
            email = verify_email_token(token)
        except ValueError:
            raise UnauthorizedError("Invalid or expired verification token")
            
        user = await self.repo.get_by_email(email)
        if not user:
            raise NotFoundError("User not found")
            
        await self.repo.verify_user_email(email)

    async def create_or_update_profile(
        self, uid: str, email: str | None, data: ProfileCreate
    ) -> dict:
        payload = data.model_dump()
        payload["email"] = email

        if await self.repo.profile_exists(uid):
            return await self.repo.update_profile(uid, payload)
        raise NotFoundError("User profile not found")

    async def get_me(self, uid: str) -> dict:
        profile = await self.repo.get_profile(uid)
        if not profile:
            raise NotFoundError("User profile not found")
        return profile

    async def delete_account(self, uid: str) -> None:
        if not await self.repo.profile_exists(uid):
            raise NotFoundError("User profile not found")

        await self.repo.delete_user(uid)

    async def request_password_reset(self, email: str, bg_tasks: BackgroundTasks) -> None:
        """Always returns silently — we never leak whether an email is registered.
        Only schedule an email send when the user actually exists.
        """
        user = await self.repo.get_by_email(email)
        if user is None:
            return
        token = create_password_reset_token(user.email)
        bg_tasks.add_task(send_password_reset_email, user.email, token)

    async def confirm_password_reset(self, token: str, new_password: str) -> None:
        try:
            email = verify_password_reset_token(token)
        except ValueError:
            raise UnauthorizedError("Invalid or expired reset token")

        user = await self.repo.get_by_email(email)
        if user is None:
            raise NotFoundError("User not found")

        await self.repo.set_password_hash(email, hash_password(new_password))