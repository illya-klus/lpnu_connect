from datetime import datetime
from pydantic import BaseModel, Field, field_validator
from app.core.sanitize import clean_text
from app.shared.types import PostScope


def _sanitize(text: str) -> str:
    """Strip whitespace, null bytes, and any HTML before storage."""
    cleaned = clean_text(text) or ""
    return cleaned.replace("\x00", "")

class PostAuthor(BaseModel):
    uid: str
    name: str
    avatar_url: str | None = None

class PostCreate(BaseModel):
    text: str = Field(..., min_length=1, max_length=5000)
    tags: list[str] = []
    scope: PostScope = PostScope.GLOBAL
    faculty: str | None = None
    group: str | None = None
    community_id: str | None = None
    image_url: str | None = None

    @field_validator("text")
    @classmethod
    def sanitize_text(cls, v: str) -> str:
        return _sanitize(v)

    @field_validator("tags", mode="before")
    @classmethod
    def sanitize_tags(cls, v: list) -> list:
        return [_sanitize(t) for t in v if isinstance(t, str)]


class PostPatch(BaseModel):
    text: str | None = Field(None, min_length=1, max_length=5000)
    tags: list[str] | None = None
    scope: PostScope | None = None
    faculty: str | None = None
    group: str | None = None
    community_id: str | None = None
    image_url: str | None = None

    @field_validator("text")
    @classmethod
    def sanitize_text(cls, v):
        return _sanitize(v) if v else v

class PostResponse(BaseModel):
    id: str
    author_id: str
    author: PostAuthor
    text: str
    tags: list[str] = []
    scope: PostScope
    faculty: str | None = None
    group: str | None = None
    community_id: str | None = None
    community_name: str | None = None
    image_url: str | None = None
    like_count: int = 0
    comment_count: int = 0
    is_hidden: bool = False
    is_liked_by_me: bool = False
    created_at: datetime | None = None
    updated_at: datetime | None = None

class CommentCreate(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)

    @field_validator("text")
    @classmethod
    def sanitize_text(cls, v: str) -> str:
        return _sanitize(v)

class CommentResponse(BaseModel):
    id: str
    post_id: str
    author_id: str
    author: PostAuthor | None = None
    text: str
    is_hidden: bool = False
    created_at: datetime | None = None

class LikeResponse(BaseModel):
    liked: bool
    like_count: int