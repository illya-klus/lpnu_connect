from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import update
from app.models.user import User


from app.core.exceptions import ConflictError
from app.models.user import User

EMAIL_UNIQUE_CONSTRAINT = "uq_users_email_lower"


class AuthRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def profile_exists(self, uid: str) -> bool:
        res = await self.db.execute(select(User.uid).where(User.uid == uid))
        return res.scalar_one_or_none() is not None

    async def email_exists(self, email: str) -> bool:
        normalized_email = self._normalize_email(email)
        res = await self.db.execute(
            select(User.uid).where(func.lower(User.email) == normalized_email)
        )
        return res.scalar_one_or_none() is not None

    async def get_by_email(self, email: str) -> User | None:
        normalized_email = self._normalize_email(email)
        res = await self.db.execute(
            select(User).where(func.lower(User.email) == normalized_email)
        )
        return res.scalar_one_or_none()

    async def create_user(self, data: dict) -> dict:
        now = datetime.now(timezone.utc)
        user = User(
            uid=str(uuid4()),
            email=self._normalize_email(data.get("email")),
            password_hash=data["password_hash"],
            name=data["name"],
            faculty=data["faculty"],
            dept=data.get("dept"),
            course=data["course"],
            group=data["group"],
            bio=data.get("bio"),
            interests=list(data.get("interests") or []),
            telegram=data.get("telegram"),
            phone=data.get("phone"),
            show_contacts=bool(data.get("show_contacts", False)),
            avatar_url=None,
            role="student",
            is_banned=False,
            created_at=now,
            updated_at=now,
        )
        self.db.add(user)
        await self._commit_or_raise_email_conflict()
        await self.db.refresh(user)
        return self._to_dict(user)

    async def create_profile(self, uid: str, data: dict) -> dict:
        now = datetime.now(timezone.utc)
        user = User(
            uid=uid,
            email=self._normalize_email(data.get("email")),
            password_hash=data["password_hash"],
            name=data["name"],
            faculty=data["faculty"],
            dept=data.get("dept"),
            course=data["course"],
            group=data["group"],
            bio=data.get("bio"),
            interests=list(data.get("interests") or []),
            telegram=data.get("telegram"),
            phone=data.get("phone"),
            show_contacts=bool(data.get("show_contacts", False)),
            avatar_url=None,
            role="student",
            is_banned=False,
            created_at=now,
            updated_at=now,
        )
        self.db.add(user)
        await self._commit_or_raise_email_conflict()
        await self.db.refresh(user)
        return self._to_dict(user)

    async def update_profile(self, uid: str, data: dict) -> dict:
        res = await self.db.execute(select(User).where(User.uid == uid))
        user = res.scalar_one()
        for k in [
            "email",
            "name",
            "faculty",
            "dept",
            "course",
            "group",
            "bio",
            "telegram",
            "phone",
            "show_contacts",
        ]:
            if k in data and data[k] is not None:
                value = self._normalize_email(data[k]) if k == "email" else data[k]
                setattr(user, k, value)
        if "interests" in data and data["interests"] is not None:
            user.interests = list(data["interests"])
        user.updated_at = datetime.now(timezone.utc)
        await self._commit_or_raise_email_conflict()
        await self.db.refresh(user)
        return self._to_dict(user)

    async def get_profile(self, uid: str) -> dict | None:
        res = await self.db.execute(select(User).where(User.uid == uid))
        user = res.scalar_one_or_none()
        if not user:
            return None
        return self._to_dict(user)

    async def _commit_or_raise_email_conflict(self) -> None:
        try:
            await self.db.commit()
        except IntegrityError as exc:
            await self.db.rollback()
            if self._is_email_unique_error(exc):
                raise ConflictError("User with this email already exists") from exc
            raise
        
    async def verify_user_email(self, email: str) -> None:
        await self.db.execute(
            update(User).where(User.email == email).values(is_verified=True)
        )
        await self.db.commit()

    async def set_password_hash(self, email: str, password_hash: str) -> None:
        await self.db.execute(
            update(User)
            .where(User.email == self._normalize_email(email))
            .values(password_hash=password_hash)
        )
        await self.db.commit()
    

    @staticmethod
    def _normalize_email(email: str | None) -> str | None:
        return email.strip().lower() if email else email

    @staticmethod
    def _is_email_unique_error(exc: IntegrityError) -> bool:
        diag = getattr(exc.orig, "diag", None)
        constraint_name = getattr(diag, "constraint_name", None)
        return (
            constraint_name == EMAIL_UNIQUE_CONSTRAINT
            or EMAIL_UNIQUE_CONSTRAINT in str(exc.orig)
        )

    @staticmethod
    def _to_dict(user: User) -> dict:
        return {
            "uid": user.uid,
            "name": user.name,
            "faculty": user.faculty,
            "dept": user.dept,
            "course": user.course,
            "group": user.group,
            "bio": user.bio,
            "interests": user.interests or [],
            "avatar_url": user.avatar_url,
            "role": user.role,
            "show_contacts": user.show_contacts,
            "telegram": user.telegram,
            "phone": user.phone,
            "email": user.email,
            "created_at": user.created_at,
        }

    # This is only for testing purposes, to clean up the database after tests
    async def delete_user(self, uid: str) -> None:
        res = await self.db.execute(select(User).where(User.uid == uid))
        user = res.scalar_one_or_none()
        if user:
            await self.db.delete(user)
            await self.db.commit()
