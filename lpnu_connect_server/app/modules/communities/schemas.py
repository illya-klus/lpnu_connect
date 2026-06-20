from datetime import datetime

from pydantic import BaseModel, Field

from app.shared.types import CommunityType, MemberRole


class CommunityCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    description: str = Field("", max_length=500)
    type: CommunityType = CommunityType.CUSTOM


class CommunityResponse(BaseModel):
    id: str
    name: str
    description: str = ""
    type: CommunityType
    owner_id: str
    member_count: int = 0
    created_at: datetime | None = None
    # Whether the request's authenticated user is already a member.
    is_member: bool = False
    member_role: MemberRole | None = None


class MemberResponse(BaseModel):
    uid: str
    role: MemberRole
    joined_at: datetime | None = None


class UpdateMemberRole(BaseModel):
    role: MemberRole
