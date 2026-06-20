"""Integration-style unit tests for community join/leave/role flows."""
from unittest.mock import MagicMock
import pytest
from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError
from app.core.security.auth import CurrentUser
from app.modules.communities.repository import CommunityRepository
from app.modules.communities.schemas import UpdateMemberRole
from app.modules.communities.service import CommunityService
from app.shared.types import MemberRole, Role

OWNER = CurrentUser(uid="owner_uid", email="o@lpnu.ua", role=Role.STUDENT)
MEMBER = CurrentUser(uid="member_uid", email="m@lpnu.ua", role=Role.STUDENT)
MODERATOR = CurrentUser(uid="mod_uid", email="mod@lpnu.ua", role=Role.MODERATOR)
ADMIN = CurrentUser(uid="admin_uid", email="a@lpnu.ua", role=Role.ADMIN)

COMMUNITY = {
    "id": "c1",
    "name": "Test Community",
    "description": "desc",
    "type": "course",
    "owner_id": "owner_uid",
    "member_count": 1,
}


def make_service(repo) -> CommunityService:
    return CommunityService(repo)


@pytest.mark.asyncio
async def test_join_community_success():
    repo = MagicMock(spec=CommunityRepository)
    repo.get.return_value = COMMUNITY
    repo.get_member.return_value = None
    service = make_service(repo)
    await service.join("c1", MEMBER)
    repo.add_member.assert_awaited_once_with("c1", MEMBER.uid, MemberRole.MEMBER)


@pytest.mark.asyncio
async def test_join_community_not_found():
    repo = MagicMock(spec=CommunityRepository)
    repo.get.return_value = None
    service = make_service(repo)
    with pytest.raises(NotFoundError):
        await service.join("c1", MEMBER)


@pytest.mark.asyncio
async def test_join_already_member_raises_conflict():
    repo = MagicMock(spec=CommunityRepository)
    repo.get.return_value = COMMUNITY
    repo.get_member.return_value = {"uid": MEMBER.uid, "role": "member"}
    service = make_service(repo)
    with pytest.raises(ConflictError):
        await service.join("c1", MEMBER)


@pytest.mark.asyncio
async def test_leave_community_success():
    repo = MagicMock(spec=CommunityRepository)
    repo.get.return_value = COMMUNITY
    repo.get_member.return_value = {"uid": MEMBER.uid, "role": "member"}
    service = make_service(repo)
    await service.leave("c1", MEMBER)
    repo.remove_member.assert_awaited_once_with("c1", MEMBER.uid)


@pytest.mark.asyncio
async def test_leave_community_not_found():
    repo = MagicMock(spec=CommunityRepository)
    repo.get.return_value = None
    service = make_service(repo)
    with pytest.raises(NotFoundError):
        await service.leave("c1", MEMBER)


@pytest.mark.asyncio
async def test_owner_cannot_leave():
    repo = MagicMock(spec=CommunityRepository)
    repo.get.return_value = COMMUNITY
    repo.get_member.return_value = {"uid": OWNER.uid, "role": "owner"}
    service = make_service(repo)
    with pytest.raises(ForbiddenError):
        await service.leave("c1", OWNER)


@pytest.mark.asyncio
async def test_update_member_role_to_moderator():
    repo = MagicMock(spec=CommunityRepository)
    repo.get.return_value = COMMUNITY
    repo.get_member.side_effect = [
        {"uid": OWNER.uid, "role": "owner"},
        {"uid": MEMBER.uid, "role": "member"},
    ]
    service = make_service(repo)
    await service.update_member_role(
        "c1", MEMBER.uid, UpdateMemberRole(role=MemberRole.MODERATOR), OWNER
    )
    repo.update_member_role.assert_awaited_once_with("c1", MEMBER.uid, MemberRole.MODERATOR)


@pytest.mark.asyncio
async def test_cannot_set_owner_role():
    repo = MagicMock(spec=CommunityRepository)
    repo.get.return_value = COMMUNITY
    repo.get_member.side_effect = [
        {"uid": OWNER.uid, "role": "owner"},
        {"uid": MEMBER.uid, "role": "member"},
    ]
    service = make_service(repo)
    with pytest.raises(ForbiddenError):
        await service.update_member_role(
            "c1", MEMBER.uid, UpdateMemberRole(role=MemberRole.OWNER), OWNER
        )


@pytest.mark.asyncio
async def test_non_owner_cannot_update_role():
    repo = MagicMock(spec=CommunityRepository)
    repo.get.return_value = COMMUNITY
    repo.get_member.side_effect = [
        {"uid": MEMBER.uid, "role": "member"},
        {"uid": "other_uid", "role": "member"},
    ]
    service = make_service(repo)
    with pytest.raises(ForbiddenError):
        await service.update_member_role(
            "c1", "other_uid", UpdateMemberRole(role=MemberRole.MODERATOR), MEMBER
        )