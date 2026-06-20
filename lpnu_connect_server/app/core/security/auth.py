from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.models.user import User
from app.settings import settings
from app.shared.types import Role

_bearer = HTTPBearer()
_JWT_ALGORITHM = "HS256"
_PASSWORD_ITERATIONS = 260_000


@dataclass
class CurrentUser:
    uid: str
    email: str | None
    role: Role
    faculty: str = ""
    group: str = ""
    is_banned: bool = False


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        _PASSWORD_ITERATIONS,
    )
    return (
        f"pbkdf2_sha256${_PASSWORD_ITERATIONS}$"
        f"{base64.urlsafe_b64encode(salt).decode('ascii')}$"
        f"{base64.urlsafe_b64encode(digest).decode('ascii')}"
    )


def verify_password(password: str, password_hash: str | None) -> bool:
    if not password_hash:
        return False
    try:
        scheme, iterations, salt_b64, digest_b64 = password_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        salt = base64.urlsafe_b64decode(salt_b64.encode("ascii"))
        expected = base64.urlsafe_b64decode(digest_b64.encode("ascii"))
        actual = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            salt,
            int(iterations),
        )
    except Exception:
        return False
    return hmac.compare_digest(actual, expected)


def create_access_token(uid: str) -> tuple[str, int]:
    expires_delta = timedelta(minutes=settings.access_token_expire_minutes)
    expires_at = datetime.now(timezone.utc) + expires_delta
    payload = {
        "sub": uid,
        "exp": int(expires_at.timestamp()),
        "iat": int(datetime.now(timezone.utc).timestamp()),
    }
    return _encode_jwt(payload), int(expires_delta.total_seconds())


def get_token_claims(
    credentials: HTTPAuthorizationCredentials = Depends(_bearer),
) -> dict:
    try:
        return _decode_jwt(credentials.credentials)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )


def get_current_uid(claims: dict = Depends(get_token_claims)) -> str:
    return claims["sub"]


async def get_current_user(
    claims: dict = Depends(get_token_claims),
    db: AsyncSession = Depends(get_db),
) -> CurrentUser:
    uid = claims["sub"]
    res = await db.execute(select(User).where(User.uid == uid))
    user = res.scalar_one_or_none()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User profile not found.",
        )
    if user.is_banned:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been banned.",
        )

    return CurrentUser(
        uid=uid,
        email=user.email,
        role=Role(user.role or Role.STUDENT),
        faculty=user.faculty or "",
        group=user.group or "",
        is_banned=bool(user.is_banned),
    )


def _encode_jwt(payload: dict) -> str:
    header = {"alg": _JWT_ALGORITHM, "typ": "JWT"}
    encoded_header = _b64_json(header)
    encoded_payload = _b64_json(payload)
    signing_input = f"{encoded_header}.{encoded_payload}".encode("ascii")
    signature = hmac.new(
        settings.jwt_secret_key.encode("utf-8"),
        signing_input,
        hashlib.sha256,
    ).digest()
    return f"{encoded_header}.{encoded_payload}.{_b64_encode(signature)}"


def _decode_jwt(token: str) -> dict:
    encoded_header, encoded_payload, encoded_signature = token.split(".", 2)
    signing_input = f"{encoded_header}.{encoded_payload}".encode("ascii")
    expected_signature = hmac.new(
        settings.jwt_secret_key.encode("utf-8"),
        signing_input,
        hashlib.sha256,
    ).digest()
    actual_signature = _b64_decode(encoded_signature)
    if not hmac.compare_digest(actual_signature, expected_signature):
        raise ValueError("Invalid token signature")

    header = json.loads(_b64_decode(encoded_header))
    if header.get("alg") != _JWT_ALGORITHM:
        raise ValueError("Unsupported token algorithm")

    payload = json.loads(_b64_decode(encoded_payload))
    if int(payload.get("exp", 0)) < int(datetime.now(timezone.utc).timestamp()):
        raise ValueError("Token expired")
    if not payload.get("sub"):
        raise ValueError("Token subject missing")
    return payload


def _b64_json(data: dict) -> str:
    return _b64_encode(json.dumps(data, separators=(",", ":")).encode("utf-8"))


def _b64_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(f"{data}{padding}".encode("ascii"))

def create_verification_token(email: str) -> str:
    expires_delta = timedelta(hours=24) # Токен живе 24 години
    expires_at = datetime.now(timezone.utc) + expires_delta
    payload = {
        "sub": email,
        "type": "email_verification",
        "exp": int(expires_at.timestamp()),
    }
    return _encode_jwt(payload)

def verify_email_token(token: str) -> str:
    try:
        payload = _decode_jwt(token)
        if payload.get("type") != "email_verification":
            raise ValueError("Invalid token type")
        return payload["sub"]
    except Exception:
        raise ValueError("Invalid or expired token")


def create_password_reset_token(email: str) -> str:
    """Single-use-ish token that authorizes a password reset. Short expiry."""
    expires_at = datetime.now(timezone.utc) + timedelta(hours=1)
    payload = {
        "sub": email,
        "type": "password_reset",
        "exp": int(expires_at.timestamp()),
    }
    return _encode_jwt(payload)


def verify_password_reset_token(token: str) -> str:
    try:
        payload = _decode_jwt(token)
        if payload.get("type") != "password_reset":
            raise ValueError("Invalid token type")
        return payload["sub"]
    except Exception:
        raise ValueError("Invalid or expired reset token")