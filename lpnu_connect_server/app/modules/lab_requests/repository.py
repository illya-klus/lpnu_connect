from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import select, update, delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.lab_request import LabRequest


class LabRequestRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create(self, data: dict) -> dict:
        now = datetime.now(timezone.utc)
        row = LabRequest(
            id=str(uuid4()),
            author_id=data["author_id"],
            title=data["title"],
            body=data["body"],
            subject=data.get("subject"),
            tech_stack=list(data.get("tech_stack") or []),
            status="open",
            created_at=now,
            updated_at=now,
        )
        self.db.add(row)
        await self.db.commit()
        return self._to_dict(row)

    async def get(self, request_id: str) -> dict | None:
        res = await self.db.execute(select(LabRequest).where(LabRequest.id == request_id))
        row = res.scalar_one_or_none()
        return self._to_dict(row) if row else None

    async def list_recent(self, limit: int, cursor_id: str | None) -> list[dict]:
        q = select(LabRequest).order_by(LabRequest.created_at.desc().nullslast(), LabRequest.id.desc())
        if cursor_id:
            cur = await self.db.execute(select(LabRequest).where(LabRequest.id == cursor_id))
            cur_row = cur.scalar_one_or_none()
            if cur_row and cur_row.created_at:
                q = q.where(
                    (LabRequest.created_at < cur_row.created_at)
                    | ((LabRequest.created_at == cur_row.created_at) & (LabRequest.id < cur_row.id))
                )
        res = await self.db.execute(q.limit(limit))
        return [self._to_dict(r) for r in res.scalars().all()]

    async def list_filtered(
        self,
        subject: str | None,
        q: str | None,
        status: str | None,
        limit: int,
        cursor_id: str | None,
    ) -> list[dict]:
        query = select(LabRequest).order_by(
            LabRequest.created_at.desc().nullslast(), LabRequest.id.desc()
        )
        if status:
            query = query.where(LabRequest.status == status)
        if subject:
            query = query.where(LabRequest.subject == subject)
        if q:
            q_lower = f"%{q.lower()}%"
            query = query.where(
                LabRequest.title.ilike(q_lower) | LabRequest.body.ilike(q_lower)
            )
        if cursor_id:
            cur = await self.db.execute(
                select(LabRequest).where(LabRequest.id == cursor_id)
            )
            cur_row = cur.scalar_one_or_none()
            if cur_row and cur_row.created_at:
                query = query.where(
                    (LabRequest.created_at < cur_row.created_at)
                    | (
                        (LabRequest.created_at == cur_row.created_at)
                        & (LabRequest.id < cur_row.id)
                    )
                )
        res = await self.db.execute(query.limit(limit))
        return [self._to_dict(r) for r in res.scalars().all()]

    async def update(self, request_id: str, data: dict) -> dict | None:
        patch = {**data, "updated_at": datetime.now(timezone.utc)}
        await self.db.execute(update(LabRequest).where(LabRequest.id == request_id).values(**patch))
        await self.db.commit()
        return await self.get(request_id)

    async def delete(self, request_id: str) -> None:
        await self.db.execute(delete(LabRequest).where(LabRequest.id == request_id))
        await self.db.commit()

    @staticmethod
    def _to_dict(r: LabRequest) -> dict:
        return {
            "id": r.id,
            "author_id": r.author_id,
            "title": r.title,
            "body": r.body,
            "subject": r.subject,
            "tech_stack": r.tech_stack or [],
            "status": r.status,
            "created_at": r.created_at,
            "updated_at": r.updated_at,
        }