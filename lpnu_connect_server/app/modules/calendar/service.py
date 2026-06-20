from datetime import timedelta

from app.core.exceptions import ForbiddenError, NotFoundError
from app.core.security.auth import CurrentUser
from app.core.security.permissions import is_moderator_or_admin
from app.modules.calendar.repository import CalendarRepository
from app.modules.calendar.schemas import CalendarItemCreate, CalendarItemPatch


class CalendarService:
    def __init__(self, repo: CalendarRepository):
        self.repo = repo

    async def list_items(
        self,
        from_dt,
        to_dt,
        kind: str | None,
        limit: int,
    ) -> list[dict]:
        if to_dt < from_dt:
            return []
        if (to_dt - from_dt) > timedelta(days=366):
            to_dt = from_dt + timedelta(days=366)
        return await self.repo.list_in_range(from_dt, to_dt, kind, limit)

    async def create(self, current_user: CurrentUser, data: CalendarItemCreate) -> dict:
        payload = data.model_dump()
        payload["author_id"] = current_user.uid
        return await self.repo.create(payload)

    async def update(
        self, item_id: str, current_user: CurrentUser, data: CalendarItemPatch
    ) -> dict:
        row = await self.repo.get(item_id)
        if not row:
            raise NotFoundError("Calendar item not found")
        if row.get("author_id") != current_user.uid and not is_moderator_or_admin(
            current_user
        ):
            raise ForbiddenError("You can only edit your own items")

        patch = data.model_dump(exclude_unset=True)
        if not patch:
            return row

        updated = await self.repo.update(item_id, patch)
        if not updated:
            raise NotFoundError("Calendar item not found")
        return updated

    async def delete(self, item_id: str, current_user: CurrentUser) -> None:
        row = await self.repo.get(item_id)
        if not row:
            raise NotFoundError("Calendar item not found")
        if row.get("author_id") != current_user.uid and not is_moderator_or_admin(
            current_user
        ):
            raise ForbiddenError("You can only delete your own items")
        await self.repo.delete(item_id)
