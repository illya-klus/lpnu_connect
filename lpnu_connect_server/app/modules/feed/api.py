from fastapi import APIRouter, Depends, Query

from app.core.security.auth import CurrentUser, get_current_user
from app.db import get_db
from app.modules.feed.repository import FeedRepository
from app.modules.feed.schemas import FeedResponse
from app.modules.feed.service import FeedService

router = APIRouter()


def _get_service(db=Depends(get_db)) -> FeedService:
    return FeedService(FeedRepository(db))


@router.get("", response_model=FeedResponse)
async def get_feed(
    scope: str = Query(
        "global",
        description="Feed scope: global | faculty | communities | all",
    ),
    faculty: str | None = Query(None, description="Required when scope=faculty"),
    limit: int = Query(20, ge=1, le=100),
    cursor: str | None = Query(None, description="Last post ID for pagination"),
    current_user: CurrentUser = Depends(get_current_user),
    service: FeedService = Depends(_get_service),
):
    if scope == "faculty" and faculty:
        items, next_cursor = await service.get_faculty_feed(
            current_user, faculty, limit, cursor
        )
    else:
        items, next_cursor = await service.get_feed(current_user, scope, limit, cursor)

    return FeedResponse(items=items, next_cursor=next_cursor)
