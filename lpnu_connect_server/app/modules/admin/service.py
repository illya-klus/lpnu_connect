from app.core.exceptions import NotFoundError
from app.core.security.auth import CurrentUser
from app.modules.admin.repository import AdminRepository
from app.modules.admin.schemas import UpdateReportStatus


class AdminService:
    def __init__(self, repo: AdminRepository):
        self.repo = repo

    async def list_reports(
        self, status: str | None, page: int, limit: int
    ) -> dict:
        items, total = await self.repo.list_reports_paginated(status, page, limit)
        
        # Математика: якщо всього 53 записи по 20 на сторінці, то сторінок буде 3
        import math
        pages = math.ceil(total / limit) if limit > 0 else 0
        
        return {
            "items": items,
            "total": total,
            "page": page,
            "limit": limit,
            "pages": pages
        }

    async def update_report(
        self, report_id: str, data: UpdateReportStatus, current_user: CurrentUser
    ) -> dict:
        report = await self.repo.get_report(report_id)
        if not report:
            raise NotFoundError("Report not found")
        payload = {"status": data.status}
        if data.notes:
            payload["notes"] = data.notes
        await self.repo.update_report(report_id, payload)
        return {**report, **payload}

    async def hide_post(self, post_id: str) -> None:
        await self.repo.set_post_hidden(post_id, True)

    async def show_post(self, post_id: str) -> None:
        await self.repo.set_post_hidden(post_id, False)

    async def hide_comment(self, post_id: str, comment_id: str) -> None:
        await self.repo.set_comment_hidden(post_id, comment_id, True)

    async def show_comment(self, post_id: str, comment_id: str) -> None:
        await self.repo.set_comment_hidden(post_id, comment_id, False)

    async def ban_user(self, uid: str) -> None:
        await self.repo.set_banned(uid, True)

    async def unban_user(self, uid: str) -> None:
        await self.repo.set_banned(uid, False)

    async def set_role(self, uid: str, role: str) -> None:
        await self.repo.set_role(uid, role)
