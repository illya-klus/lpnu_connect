from app.core.exceptions import ForbiddenError, NotFoundError
from app.core.security.auth import CurrentUser
from app.core.security.permissions import is_moderator_or_admin
from app.modules.lab_requests.repository import LabRequestRepository
from app.modules.lab_requests.schemas import LabRequestCreate, LabRequestUpdate


class LabRequestService:
    def __init__(self, repo: LabRequestRepository):
        self.repo = repo

    async def create(self, current_user: CurrentUser, data: LabRequestCreate) -> dict:
        payload = data.model_dump()
        payload["author_id"] = current_user.uid
        return await self.repo.create(payload)

    async def get(self, request_id: str) -> dict:
        row = await self.repo.get(request_id)
        if not row:
            raise NotFoundError("Lab request not found")
        return row

    async def list_requests(
        self,
        subject: str | None,
        q: str | None,
        status: str | None,
        limit: int,
        cursor_id: str | None,
    ) -> list[dict]:
        return await self.repo.list_filtered(subject, q, status, limit, cursor_id)

    async def update(
        self, request_id: str, current_user: CurrentUser, data: LabRequestUpdate
    ) -> dict:
        row = await self.repo.get(request_id)
        if not row:
            raise NotFoundError("Lab request not found")
        if row.get("author_id") != current_user.uid and not is_moderator_or_admin(current_user):
            raise ForbiddenError("You can only edit your own requests")
        patch = data.model_dump(exclude_unset=True)
        if not patch:
            return row
        updated = await self.repo.update(request_id, patch)
        if not updated:
            raise NotFoundError("Lab request not found")
        return updated

    async def delete(self, request_id: str, current_user: CurrentUser) -> None:
        row = await self.repo.get(request_id)
        if not row:
            raise NotFoundError("Lab request not found")
        if row.get("author_id") != current_user.uid and not is_moderator_or_admin(current_user):
            raise ForbiddenError("You can only delete your own requests")
        await self.repo.delete(request_id)