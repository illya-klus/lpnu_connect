from datetime import datetime

from pydantic import BaseModel, Field

from app.shared.types import Role


class UserPublicProfile(BaseModel):
    uid: str
    name: str
    faculty: str
    dept: str | None = None
    course: int
    group: str
    bio: str | None = None
    interests: list[str] = []
    avatar_url: str | None = None
    role: Role = Role.STUDENT
    # contacts shown only when show_contacts=True
    telegram: str | None = None
    phone: str | None = None


class ProfileUpdate(BaseModel):
    name: str | None = Field(None, min_length=2, max_length=100)
    faculty: str | None = None
    dept: str | None = None
    course: int | None = Field(None, ge=1, le=6)
    group: str | None = None
    bio: str | None = Field(None, max_length=500)
    interests: list[str] | None = None
    telegram: str | None = None
    phone: str | None = None
    show_contacts: bool | None = None
    avatar_url: str | None = None


class UserSearchResult(BaseModel):
    uid: str
    name: str
    faculty: str
    course: int
    group: str
    avatar_url: str | None = None
