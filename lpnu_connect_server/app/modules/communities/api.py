from fastapi import APIRouter, Depends, Query, status

from app.api.schemas.common import MessageResponse
from app.core.security.auth import CurrentUser, get_current_user
from app.db import get_db
from app.modules.communities.repository import CommunityRepository
from app.modules.communities.schemas import (
    CommunityCreate,
    CommunityResponse,
    MemberResponse,
    UpdateMemberRole,
)
from app.modules.communities.service import CommunityService

router = APIRouter()


def _get_service(db=Depends(get_db)) -> CommunityService:
    return CommunityService(CommunityRepository(db))


@router.get("", response_model=list[CommunityResponse])
async def list_communities(
    limit: int = Query(20, ge=1, le=100),
    cursor: str | None = Query(None),
    q: str | None = Query(None, description="Search by name"),
    current_user: CurrentUser = Depends(get_current_user),
    service: CommunityService = Depends(_get_service),
):
    if q:
        return await service.search(q, limit, viewer=current_user)
    return await service.list_communities(limit, cursor, viewer=current_user)


@router.post("", response_model=CommunityResponse, status_code=status.HTTP_201_CREATED)
async def create_community(
    body: CommunityCreate,
    current_user: CurrentUser = Depends(get_current_user),
    service: CommunityService = Depends(_get_service),
):
    return await service.create(current_user, body)


@router.delete("/{community_id}", response_model=MessageResponse)
async def delete_community(
    community_id: str,
    current_user: CurrentUser = Depends(get_current_user),
    service: CommunityService = Depends(_get_service),
):
    await service.delete(community_id, current_user)
    return {"message": "Community deleted"}


@router.get("/{community_id}", response_model=CommunityResponse)
async def get_community(
    community_id: str,
    current_user: CurrentUser = Depends(get_current_user),
    service: CommunityService = Depends(_get_service),
):
    return await service.get(community_id, viewer=current_user)


@router.post("/{community_id}/join", response_model=MessageResponse)
async def join_community(
    community_id: str,
    current_user: CurrentUser = Depends(get_current_user),
    service: CommunityService = Depends(_get_service),
):
    await service.join(community_id, current_user)
    return {"message": "Joined community"}


@router.post("/{community_id}/leave", response_model=MessageResponse)
async def leave_community(
    community_id: str,
    current_user: CurrentUser = Depends(get_current_user),
    service: CommunityService = Depends(_get_service),
):
    await service.leave(community_id, current_user)
    return {"message": "Left community"}


@router.get("/{community_id}/members", response_model=list[MemberResponse])
async def get_members(
    community_id: str,
    limit: int = Query(50, ge=1, le=200),
    cursor: str | None = Query(None),
    current_user: CurrentUser = Depends(get_current_user),
    service: CommunityService = Depends(_get_service),
):
    return await service.get_members(community_id, limit, cursor)


@router.patch("/{community_id}/members/{uid}/role", response_model=MessageResponse)
async def update_member_role(
    community_id: str,
    uid: str,
    body: UpdateMemberRole,
    current_user: CurrentUser = Depends(get_current_user),
    service: CommunityService = Depends(_get_service),
):
    await service.update_member_role(community_id, uid, body, current_user)
    return {"message": "Role updated"}
