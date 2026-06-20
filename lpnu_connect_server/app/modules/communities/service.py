from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError
from app.core.security.auth import CurrentUser
from app.modules.communities.policies import (
    can_manage_community,
    can_update_member_role,
)
from app.modules.communities.repository import CommunityRepository
from app.modules.communities.schemas import CommunityCreate, UpdateMemberRole
from app.shared.types import MemberRole


class CommunityService:
    def __init__(self, repo: CommunityRepository):
        self.repo = repo

    async def create(self, current_user: CurrentUser, data: CommunityCreate) -> dict:
        payload = data.model_dump()
        payload["owner_id"] = current_user.uid
        community = await self.repo.create(payload)
        # Owner is automatically a member with role=owner
        await self.repo.add_member(community["id"], current_user.uid, MemberRole.OWNER)
        return community

    async def get(self, community_id: str, viewer: CurrentUser | None = None) -> dict:
        c = await self.repo.get(community_id)
        if not c:
            raise NotFoundError("Community not found")
        return await self._annotate(c, viewer)

    async def list_communities(
        self, limit: int, cursor_id: str | None, viewer: CurrentUser | None = None
    ) -> list[dict]:
        rows = await self.repo.list_communities(limit, cursor_id)
        return await self._annotate_many(rows, viewer)

    async def search(self, q: str, limit: int, viewer: CurrentUser | None = None) -> list[dict]:
        rows = await self.repo.search(q, limit)
        return await self._annotate_many(rows, viewer)

    # ── Internal: stamp is_member / member_role onto each community dict ──
    async def _annotate_many(
        self, communities: list[dict], viewer: CurrentUser | None
    ) -> list[dict]:
        if not viewer or not communities:
            return [{**c, "is_member": False, "member_role": None} for c in communities]
        joined = await self.repo.get_user_membership_map(viewer.uid)
        return [
            {**c, "is_member": c["id"] in joined, "member_role": joined.get(c["id"])}
            for c in communities
        ]

    async def _annotate(self, community: dict, viewer: CurrentUser | None) -> dict:
        if not viewer:
            return {**community, "is_member": False, "member_role": None}
        member = await self.repo.get_member(community["id"], viewer.uid)
        return {
            **community,
            "is_member": bool(member),
            "member_role": member.get("role") if member else None,
        }

    async def join(self, community_id: str, current_user: CurrentUser) -> None:
        if not await self.repo.get(community_id):
            raise NotFoundError("Community not found")
        if await self.repo.get_member(community_id, current_user.uid):
            raise ConflictError("Already a member")
        await self.repo.add_member(community_id, current_user.uid, MemberRole.MEMBER)

    async def leave(self, community_id: str, current_user: CurrentUser) -> None:
        community = await self.repo.get(community_id)
        if not community:
            raise NotFoundError("Community not found")
        member = await self.repo.get_member(community_id, current_user.uid)
        if not member:
            raise NotFoundError("You are not a member")
        if community.get("owner_id") == current_user.uid:
            raise ForbiddenError("Owner cannot leave the community")
        await self.repo.remove_member(community_id, current_user.uid)

    async def get_members(
        self, community_id: str, limit: int, cursor_id: str | None
    ) -> list[dict]:
        if not await self.repo.get(community_id):
            raise NotFoundError("Community not found")
        return await self.repo.get_members(community_id, limit, cursor_id)

    async def delete(self, community_id: str, current_user: CurrentUser) -> None:
        community = await self.repo.get(community_id)
        if not community:
            raise NotFoundError("Community not found")
        if not can_manage_community(community, current_user):
            raise ForbiddenError("You cannot delete this community")
        await self.repo.delete_community(community_id)

    async def update_member_role(
        self,
        community_id: str,
        target_uid: str,
        data: UpdateMemberRole,
        current_user: CurrentUser,
    ) -> None:
        community = await self.repo.get(community_id)
        if not community:
            raise NotFoundError("Community not found")

        actor_member = await self.repo.get_member(community_id, current_user.uid)
        if not actor_member:
            raise ForbiddenError("You are not a member of this community")

        if not can_update_member_role(actor_member["role"], current_user, data.role):
            raise ForbiddenError("You cannot set this role")

        if not await self.repo.get_member(community_id, target_uid):
            raise NotFoundError("Target user is not a member")

        await self.repo.update_member_role(community_id, target_uid, data.role)
