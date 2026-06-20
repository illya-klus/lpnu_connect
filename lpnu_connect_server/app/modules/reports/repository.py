from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.report import Report


class ReportRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create(self, data: dict) -> dict:
        now = datetime.now(timezone.utc)
        r = Report(
            id=str(uuid4()),
            entity_type=(data["entity_type"].value if hasattr(data["entity_type"], "value") else str(data["entity_type"])),
            entity_id=str(data["entity_id"]),
            reason=data["reason"],
            reporter_id=data["reporter_id"],
            status="pending",
            notes=None,
            created_at=now,
        )
        self.db.add(r)
        await self.db.commit()
        return self._to_dict(r)

    async def get(self, report_id: str) -> dict | None:
        res = await self.db.execute(select(Report).where(Report.id == report_id))
        r = res.scalar_one_or_none()
        return self._to_dict(r) if r else None

    async def list_reports(
        self,
        status: str | None = None,
        limit: int = 50,
        cursor_id: str | None = None,
    ) -> list[dict]:
        q = select(Report).order_by(Report.created_at.asc().nullslast(), Report.id.asc())
        if status:
            q = q.where(Report.status == status)
        if cursor_id:
            cur = await self.db.execute(select(Report).where(Report.id == cursor_id))
            cur_r = cur.scalar_one_or_none()
            if cur_r and cur_r.created_at:
                q = q.where(
                    (Report.created_at > cur_r.created_at)
                    | ((Report.created_at == cur_r.created_at) & (Report.id > cur_r.id))
                )
        res = await self.db.execute(q.limit(limit))
        return [self._to_dict(x) for x in res.scalars().all()]

    async def update_status(self, report_id: str, status: str, notes: str | None = None) -> None:
        await self.db.execute(
            update(Report)
            .where(Report.id == report_id)
            .values(status=status, notes=notes)
        )
        await self.db.commit()

    @staticmethod
    def _to_dict(r: Report) -> dict:
        return {
            "id": r.id,
            "entity_type": r.entity_type,
            "entity_id": r.entity_id,
            "reason": r.reason,
            "reporter_id": r.reporter_id,
            "status": r.status,
            "created_at": r.created_at,
        }
