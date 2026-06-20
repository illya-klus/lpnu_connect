from fastapi import APIRouter, Depends, Header, HTTPException, Request, status, BackgroundTasks
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.security.auth import CurrentUser, get_current_user
from app.db import get_db
from app.modules.auth.repository import AuthRepository
from app.modules.auth.schemas import (
    BootstrapResponse,
    LoginRequest,
    LoginResponse,
    PasswordResetConfirm,
    PasswordResetRequest,
    ProfileCreate,
    ProfileResponse,
    RegisterRequest,
)
from app.modules.auth.service import AuthService
from app.modules.system.dev_bootstrap import bootstrap_empty_database
from app.settings import settings

router = APIRouter()
limiter = Limiter(key_func=get_remote_address)


def _require_dev_secret(x_dev_auth: str | None) -> None:
    if settings.app_env != "development":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
    if not settings.dev_auth_secret or (x_dev_auth or "") != settings.dev_auth_secret:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Dev-Auth",
        )


def _get_service(db=Depends(get_db)) -> AuthService:
    return AuthService(AuthRepository(db))


@router.post(
    "/bootstrap-empty-db",
    response_model=BootstrapResponse,
    summary="[dev] Insert minimal users + welcome post when DB has zero users",
)
async def bootstrap_empty_db_route(
    x_dev_auth: str | None = Header(None, alias="X-Dev-Auth"),
    db=Depends(get_db),
):
    _require_dev_secret(x_dev_auth)
    result = await bootstrap_empty_database(db)
    return result


@router.post(
    "/login",
    response_model=LoginResponse,
    summary="Sign in with email/password and return access token plus profile",
)
@limiter.limit("5/minute")
async def login(
    request: Request,
    body: LoginRequest,
    service: AuthService = Depends(_get_service),
):
    return await service.login(body)


@router.post(
    "/register",
    response_model=ProfileResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a user with email/password and create a local profile",
)
async def register(
    body: RegisterRequest,
    background_tasks: BackgroundTasks,
    service: AuthService = Depends(_get_service),
):
    return await service.register(body, background_tasks)


# === НОВИЙ ЕНДПОІНТ ДЛЯ ПІДТВЕРДЖЕННЯ ПОШТИ ===
@router.get(
    "/verify-email",
    status_code=status.HTTP_200_OK,
    summary="Verify user email by token",
)
async def verify_email(
    token: str,
    service: AuthService = Depends(_get_service),
):
    await service.verify_email(token)
    return {"message": "Email successfully verified!"}


@router.post(
    "/profile",
    response_model=ProfileResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create or update own profile",
)
async def create_profile(
    body: ProfileCreate,
    current_user: CurrentUser = Depends(get_current_user),
    service: AuthService = Depends(_get_service),
):
    return await service.create_or_update_profile(
        uid=current_user.uid,
        email=current_user.email,
        data=body,
    )


@router.get("/me", response_model=ProfileResponse, summary="Get own profile")
async def get_me(
    current_user: CurrentUser = Depends(get_current_user),
    service: AuthService = Depends(_get_service),
):
    return await service.get_me(current_user.uid)


@router.post(
    "/password-reset/request",
    status_code=status.HTTP_202_ACCEPTED,
    summary="Request a password reset email (always returns 202 to avoid email enumeration)",
)
@limiter.limit("3/minute")
async def request_password_reset(
    request: Request,
    body: PasswordResetRequest,
    background_tasks: BackgroundTasks,
    service: AuthService = Depends(_get_service),
):
    await service.request_password_reset(body.email, background_tasks)
    return {"message": "If that email is registered, a reset link has been sent."}


@router.post(
    "/password-reset/confirm",
    status_code=status.HTTP_200_OK,
    summary="Set a new password using the reset token from email",
)
@limiter.limit("5/minute")
async def confirm_password_reset(
    request: Request,
    body: PasswordResetConfirm,
    service: AuthService = Depends(_get_service),
):
    await service.confirm_password_reset(body.token, body.new_password)
    return {"message": "Password updated. Please sign in with your new password."}


@router.delete(
    "/me",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete own account permanently"
)
async def delete_my_account(
    current_user: CurrentUser = Depends(get_current_user),
    service: AuthService = Depends(_get_service),
):
    await service.delete_account(current_user.uid)
    return None