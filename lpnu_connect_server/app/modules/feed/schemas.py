from pydantic import BaseModel

from app.modules.posts.schemas import PostResponse


class FeedResponse(BaseModel):
    items: list[PostResponse]
    next_cursor: str | None = None
