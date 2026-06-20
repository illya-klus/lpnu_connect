from app.core.security.auth import CurrentUser
from app.shared.types import MemberRole, Role


def can_manage_community(community: dict, current_user: CurrentUser) -> bool:
    """Owner, moderator, or site admin can manage (including delete) a community."""
    if current_user.role in (Role.ADMIN, Role.MODERATOR):
        return True
    return community.get("owner_id") == current_user.uid


def can_update_member_role(
    member_role: str, actor: CurrentUser, target_role: MemberRole
) -> bool:
    """Only owner or site admin can promote/demote members.
    Nobody can set role=owner through the API (that's handled during creation)."""
    if target_role == MemberRole.OWNER:
        return False
    if actor.role == Role.ADMIN:
        return True
    return member_role == MemberRole.OWNER
