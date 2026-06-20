from __future__ import annotations

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.post import Post, PostComment
from app.models.report import Report
from app.models.user import User


class AdminRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    # ── Users ──────────────────────────────────────────────────────────────

    async def set_banned(self, uid: str, banned: bool) -> None:
        await self.db.execute(update(User).where(User.uid == uid).values(is_banned=banned))
        await self.db.commit()

    async def set_role(self, uid: str, role: str) -> None:
        await self.db.execute(update(User).where(User.uid == uid).values(role=role))
        await self.db.commit()

    # ── Posts ──────────────────────────────────────────────────────────────

    async def set_post_hidden(self, post_id: str, hidden: bool) -> None:
        await self.db.execute(update(Post).where(Post.id == post_id).values(is_hidden=hidden))
        await self.db.commit()

    async def set_comment_hidden(self, post_id: str, comment_id: str, hidden: bool) -> None:
        await self.db.execute(
            update(PostComment)
            .where((PostComment.post_id == post_id) & (PostComment.id == comment_id))
            .values(is_hidden=hidden)
        )
        await self.db.commit()

    # ── Reports ────────────────────────────────────────────────────────────

    async def list_reports_paginated(
        self, status: str | None, page: int, limit: int
    ) -> tuple[list[dict], int]:
        from sqlalchemy import func as sa_func

        # total count
        cq = select(sa_func.count()).select_from(Report)
        if status:
            cq = cq.where(Report.status == status)
        total = int((await self.db.execute(cq)).scalar() or 0)

        # page slice
        q = select(Report).order_by(Report.created_at.desc().nullslast(), Report.id.desc())
        if status:
            q = q.where(Report.status == status)
        page = max(1, page)
        limit = max(1, limit)
        q = q.offset((page - 1) * limit).limit(limit)
        rows = (await self.db.execute(q)).scalars().all()

        items = [
            {
                "id": r.id,
                "entity_type": r.entity_type,
                "entity_id": r.entity_id,
                "reason": r.reason,
                "reporter_id": r.reporter_id,
                "status": r.status,
                "notes": r.notes,
                "created_at": r.created_at,
            }
            for r in rows
        ]
        return items, total

    async def list_reports(
        self, status: str | None = None, limit: int = 50, cursor_id: str | None = None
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
        rows = res.scalars().all()
        return [
            {
                "id": r.id,
                "entity_type": r.entity_type,
                "entity_id": r.entity_id,
                "reason": r.reason,
                "reporter_id": r.reporter_id,
                "status": r.status,
                "created_at": r.created_at,
            }
            for r in rows
        ]

    async def update_report(self, report_id: str, data: dict) -> None:
        await self.db.execute(update(Report).where(Report.id == report_id).values(**data))
        await self.db.commit()

    async def get_report(self, report_id: str) -> dict | None:
        res = await self.db.execute(select(Report).where(Report.id == report_id))
        r = res.scalar_one_or_none()
        if not r:
            return None
        return {
            "id": r.id,
            "entity_type": r.entity_type,
            "entity_id": r.entity_id,
            "reason": r.reason,
            "reporter_id": r.reporter_id,
            "status": r.status,
            "created_at": r.created_at,
        }
