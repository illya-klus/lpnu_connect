from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.community import Community, CommunityMember


class CommunityRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create(self, data: dict) -> dict:
        now = datetime.now(timezone.utc)
        c = Community(
            id=str(uuid4()),
            name=data["name"],
            description=data.get("description") or "",
            type=(data.get("type").value if hasattr(data.get("type"), "value") else (data.get("type") or "custom")),
            owner_id=data["owner_id"],
            member_count=1,
            created_at=now,
        )
        self.db.add(c)
        await self.db.commit()
        return self._to_dict(c)

    async def get(self, community_id: str) -> dict | None:
        res = await self.db.execute(select(Community).where(Community.id == community_id))
        c = res.scalar_one_or_none()
        return self._to_dict(c) if c else None

    async def list_communities(self, limit: int = 20, cursor_id: str | None = None) -> list[dict]:
        q = select(Community).order_by(Community.created_at.asc().nullslast(), Community.id.asc())
        if cursor_id:
            cur = await self.db.execute(select(Community).where(Community.id == cursor_id))
            cur_c = cur.scalar_one_or_none()
            if cur_c and cur_c.created_at:
                q = q.where(
                    (Community.created_at > cur_c.created_at)
                    | ((Community.created_at == cur_c.created_at) & (Community.id > cur_c.id))
                )
        res = await self.db.execute(q.limit(limit))
        rows = res.scalars().all()
        return [self._to_dict(r) for r in rows]

    async def search(self, q: str, limit: int = 20) -> list[dict]:
        res = await self.db.execute(
            select(Community)
            .where(Community.name.ilike(f"%{q}%"))
            .order_by(Community.name.asc())
            .limit(limit)
        )
        return [self._to_dict(r) for r in res.scalars().all()]

    # ── Membership ─────────────────────────────────────────────────────────

    async def get_member(self, community_id: str, uid: str) -> dict | None:
        res = await self.db.execute(
            select(CommunityMember).where(
                (CommunityMember.community_id == community_id)
                & (CommunityMember.user_id == uid)
            )
        )
        m = res.scalar_one_or_none()
        if not m:
            return None
        return {"uid": m.user_id, "role": m.role, "joined_at": m.joined_at}

    async def add_member(self, community_id: str, uid: str, role: str) -> None:
        now = datetime.now(timezone.utc)
        m = CommunityMember(
            id=str(uuid4()),
            community_id=community_id,
            user_id=uid,
            role=(role.value if hasattr(role, "value") else str(role)),
            joined_at=now,
        )
        self.db.add(m)
        await self.db.execute(
            update(Community)
            .where(Community.id == community_id)
            .values(member_count=Community.member_count + 1)
        )
        await self.db.commit()

    async def remove_member(self, community_id: str, uid: str) -> None:
        await self.db.execute(
            delete(CommunityMember).where(
                (CommunityMember.community_id == community_id)
                & (CommunityMember.user_id == uid)
            )
        )
        await self.db.execute(
            update(Community)
            .where(Community.id == community_id)
            .values(member_count=func.greatest(Community.member_count - 1, 0))
        )
        await self.db.commit()

    async def update_member_role(self, community_id: str, uid: str, role: str) -> None:
        await self.db.execute(
            update(CommunityMember)
            .where(
                (CommunityMember.community_id == community_id)
                & (CommunityMember.user_id == uid)
            )
            .values(role=(role.value if hasattr(role, "value") else str(role)))
        )
        await self.db.commit()

    async def get_members(
        self, community_id: str, limit: int = 50, cursor_id: str | None = None
    ) -> list[dict]:
        q = (
            select(CommunityMember)
            .where(CommunityMember.community_id == community_id)
            .order_by(CommunityMember.joined_at.asc().nullslast(), CommunityMember.id.asc())
        )
        if cursor_id:
            cur = await self.db.execute(
                select(CommunityMember).where(CommunityMember.id == cursor_id)
            )
            cur_m = cur.scalar_one_or_none()
            if cur_m and cur_m.joined_at:
                q = q.where(
                    (CommunityMember.joined_at > cur_m.joined_at)
                    | (
                        (CommunityMember.joined_at == cur_m.joined_at)
                        & (CommunityMember.id > cur_m.id)
                    )
                )
        res = await self.db.execute(q.limit(limit))
        rows = res.scalars().all()
        return [{"uid": r.user_id, "role": r.role, "joined_at": r.joined_at} for r in rows]

    async def delete_community(self, community_id: str) -> None:
        await self.db.execute(
            delete(CommunityMember).where(CommunityMember.community_id == community_id)
        )
        await self.db.execute(delete(Community).where(Community.id == community_id))
        await self.db.commit()

    async def get_user_community_ids(self, uid: str) -> list[str]:
        res = await self.db.execute(
            select(CommunityMember.community_id).where(CommunityMember.user_id == uid)
        )
        return [x for x in res.scalars().all()]

    async def get_user_membership_map(self, uid: str) -> dict[str, str]:
        """Returns {community_id: role} for every community the user belongs to."""
        res = await self.db.execute(
            select(CommunityMember.community_id, CommunityMember.role).where(
                CommunityMember.user_id == uid
            )
        )
        return {row[0]: row[1] for row in res.all()}

    @staticmethod
    def _to_dict(c: Community) -> dict:
        return {
            "id": c.id,
            "name": c.name,
            "description": c.description,
            "type": c.type,
            "owner_id": c.owner_id,
            "member_count": c.member_count,
            "created_at": c.created_at,
        }
