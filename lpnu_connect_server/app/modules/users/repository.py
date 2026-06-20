from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import and_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User


class UserRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get(self, uid: str) -> dict | None:
        res = await self.db.execute(select(User).where(User.uid == uid))
        u = res.scalar_one_or_none()
        return self._to_dict(u) if u else None

    async def update(self, uid: str, data: dict) -> dict:
        patch = {**data, "updated_at": datetime.now(timezone.utc)}
        await self.db.execute(update(User).where(User.uid == uid).values(**patch))
        await self.db.commit()
        row = await self.get(uid)
        assert row is not None
        return row

    async def search(
        self,
        faculty: str | None = None,
        course: int | None = None,
        group: str | None = None,
        q: str | None = None,
        limit: int = 20,
    ) -> list[dict]:
        conds = []
        if faculty:
            conds.append(User.faculty == faculty)
        if course:
            conds.append(User.course == course)
        if group:
            conds.append(User.group == group)
        if q:
            conds.append(User.name.ilike(f"%{q}%"))

        stmt = select(User).order_by(User.name.asc()).limit(limit)
        if conds:
            stmt = stmt.where(and_(*conds))

        res = await self.db.execute(stmt)
        return [self._to_dict(u) for u in res.scalars().all()]

    @staticmethod
    def _to_dict(u: User) -> dict:
        return {
            "uid": u.uid,
            "name": u.name,
            "faculty": u.faculty,
            "dept": u.dept,
            "course": u.course,
            "group": u.group,
            "bio": u.bio,
            "interests": u.interests or [],
            "avatar_url": u.avatar_url,
            "role": u.role,
            "telegram": u.telegram,
            "phone": u.phone,
            "show_contacts": u.show_contacts,
        }
