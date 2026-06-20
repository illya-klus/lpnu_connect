from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import and_, delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.calendar_item import CalendarItem


class CalendarRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create(self, data: dict) -> dict:
        now = datetime.now(timezone.utc)
        row = CalendarItem(
            id=str(uuid4()),
            author_id=data["author_id"],
            kind=data["kind"],
            title=data["title"],
            description=data.get("description") or "",
            starts_at=data["starts_at"],
            ends_at=data.get("ends_at"),
            location=data.get("location"),
            pinned=False,
            created_at=now,
            updated_at=now,
        )
        self.db.add(row)
        await self.db.commit()
        return self._to_dict(row)

    async def get(self, item_id: str) -> dict | None:
        res = await self.db.execute(select(CalendarItem).where(CalendarItem.id == item_id))
        row = res.scalar_one_or_none()
        return self._to_dict(row) if row else None

    async def list_in_range(
        self,
        from_dt: datetime,
        to_dt: datetime,
        kind: str | None,
        limit: int,
    ) -> list[dict]:
        conds = [CalendarItem.starts_at >= from_dt, CalendarItem.starts_at <= to_dt]
        if kind:
            conds.append(CalendarItem.kind == kind)
        q = (
            select(CalendarItem)
            .where(and_(*conds))
            .order_by(CalendarItem.starts_at.asc(), CalendarItem.id.asc())
            .limit(limit)
        )
        res = await self.db.execute(q)
        return [self._to_dict(r) for r in res.scalars().all()]

    async def update(self, item_id: str, data: dict) -> dict | None:
        patch = {**data, "updated_at": datetime.now(timezone.utc)}
        await self.db.execute(update(CalendarItem).where(CalendarItem.id == item_id).values(**patch))
        await self.db.commit()
        return await self.get(item_id)

    async def delete(self, item_id: str) -> None:
        await self.db.execute(delete(CalendarItem).where(CalendarItem.id == item_id))
        await self.db.commit()

    @staticmethod
    def _to_dict(r: CalendarItem) -> dict:
        return {
            "id": r.id,
            "author_id": r.author_id,
            "kind": r.kind,
            "title": r.title,
            "description": r.description,
            "starts_at": r.starts_at,
            "ends_at": r.ends_at,
            "location": r.location,
            "pinned": r.pinned,
            "created_at": r.created_at,
            "updated_at": r.updated_at,
        }
