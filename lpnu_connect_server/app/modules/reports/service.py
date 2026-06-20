from app.core.security.auth import CurrentUser
from app.modules.reports.repository import ReportRepository
from app.modules.reports.schemas import ReportCreate


class ReportService:
    def __init__(self, repo: ReportRepository):
        self.repo = repo

    async def create_report(self, current_user: CurrentUser, data: ReportCreate) -> dict:
        payload = data.model_dump()
        payload["reporter_id"] = current_user.uid
        return await self.repo.create(payload)
