from datetime import datetime

from fastapi import APIRouter, Depends, Query, status

from app.api.schemas.common import MessageResponse
from app.core.security.auth import CurrentUser, get_current_user
from app.db import get_db
from app.modules.calendar.repository import CalendarRepository
from app.modules.calendar.schemas import (
    CalendarItemCreate,
    CalendarItemPatch,
    CalendarItemResponse,
)
from app.modules.calendar.service import CalendarService

router = APIRouter()


def _get_service(db=Depends(get_db)) -> CalendarService:
    return CalendarService(CalendarRepository(db))


@router.get("/items", response_model=list[CalendarItemResponse])
async def list_calendar_items(
    from_ts: datetime = Query(..., alias="from"),
    to_ts: datetime = Query(..., alias="to"),
    kind: str | None = Query(None, description="event | deadline"),
    limit: int = Query(200, ge=1, le=500),
    current_user: CurrentUser = Depends(get_current_user),
    service: CalendarService = Depends(_get_service),
):
    """List calendar entries whose `starts_at` falls within [from, to] (inclusive)."""
    return await service.list_items(from_ts, to_ts, kind, limit)


@router.post("/items", response_model=CalendarItemResponse, status_code=status.HTTP_201_CREATED)
async def create_calendar_item(
    body: CalendarItemCreate,
    current_user: CurrentUser = Depends(get_current_user),
    service: CalendarService = Depends(_get_service),
):
    return await service.create(current_user, body)


@router.patch("/items/{item_id}", response_model=CalendarItemResponse)
async def patch_calendar_item(
    item_id: str,
    body: CalendarItemPatch,
    current_user: CurrentUser = Depends(get_current_user),
    service: CalendarService = Depends(_get_service),
):
    return await service.update(item_id, current_user, body)


@router.delete("/items/{item_id}", response_model=MessageResponse)
async def delete_calendar_item(
    item_id: str,
    current_user: CurrentUser = Depends(get_current_user),
    service: CalendarService = Depends(_get_service),
):
    await service.delete(item_id, current_user)
    return {"message": "Calendar item deleted"}
