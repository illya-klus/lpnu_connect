"""Unit tests for CommunityService."""
from unittest.mock import MagicMock

import pytest

from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError
from app.core.security.auth import CurrentUser
from app.modules.communities.repository import CommunityRepository
from app.modules.communities.schemas import CommunityCreate, UpdateMemberRole
from app.modules.communities.service import CommunityService
from app.shared.types import CommunityType, MemberRole, Role

OWNER = CurrentUser(uid="owner_uid", email="o@lpnu.ua", role=Role.STUDENT)
MEMBER = CurrentUser(uid="member_uid", email="m@lpnu.ua", role=Role.STUDENT)
ADMIN = CurrentUser(uid="admin_uid", email="a@lpnu.ua", role=Role.ADMIN)

COMMUNITY = {
    "id": "c1",
    "name": "КН-2 курс",
    "description": "",
    "type": "course",
    "owner_id": "owner_uid",
    "member_count": 1,
}


def make_service(repo) -> CommunityService:
    return CommunityService(repo)


@pytest.mark.asyncio
async def test_create_community_adds_owner_as_member():
    repo = MagicMock(spec=CommunityRepository)
    repo.create.return_value = COMMUNITY
    service = make_service(repo)

    data = CommunityCreate(name="КН-2 курс", type=CommunityType.COURSE)
    result = await service.create(OWNER, data)

    repo.create.assert_awaited_once()
    repo.add_member.assert_awaited_once_with("c1", OWNER.uid, MemberRole.OWNER)


@pytest.mark.asyncio
async def test_join_already_member_raises():
    repo = MagicMock(spec=CommunityRepository)
    repo.get.return_value = COMMUNITY
    repo.get_member.return_value = {"uid": MEMBER.uid, "role": "member"}
    service = make_service(repo)

    with pytest.raises(ConflictError):
        await service.join("c1", MEMBER)


@pytest.mark.asyncio
async def test_owner_cannot_leave():
    repo = MagicMock(spec=CommunityRepository)
    repo.get.return_value = COMMUNITY
    repo.get_member.return_value = {"uid": OWNER.uid, "role": "owner"}
    service = make_service(repo)

    with pytest.raises(ForbiddenError):
        await service.leave("c1", OWNER)


@pytest.mark.asyncio
async def test_leave_community():
    repo = MagicMock(spec=CommunityRepository)
    repo.get.return_value = COMMUNITY
    repo.get_member.return_value = {"uid": MEMBER.uid, "role": "member"}
    service = make_service(repo)

    await service.leave("c1", MEMBER)
    repo.remove_member.assert_awaited_once_with("c1", MEMBER.uid)


@pytest.mark.asyncio
async def test_cannot_set_owner_role():
    repo = MagicMock(spec=CommunityRepository)
    repo.get.return_value = COMMUNITY
    repo.get_member.side_effect = [
        {"uid": OWNER.uid, "role": "owner"},  # actor
        {"uid": MEMBER.uid, "role": "member"},  # target
    ]
    service = make_service(repo)

    with pytest.raises(ForbiddenError):
        await service.update_member_role(
            "c1", MEMBER.uid, UpdateMemberRole(role=MemberRole.OWNER), OWNER
        )
