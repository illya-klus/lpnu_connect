from fastapi import APIRouter, Depends, status

from app.core.security.auth import CurrentUser, get_current_user
from app.db import get_db
from app.modules.reports.repository import ReportRepository
from app.modules.reports.schemas import ReportCreate, ReportResponse
from app.modules.reports.service import ReportService

router = APIRouter()


def _get_service(db=Depends(get_db)) -> ReportService:
    return ReportService(ReportRepository(db))


@router.post("", response_model=ReportResponse, status_code=status.HTTP_201_CREATED)
async def create_report(
    body: ReportCreate,
    current_user: CurrentUser = Depends(get_current_user),
    service: ReportService = Depends(_get_service),
):
    """Submit a report on a post, comment, or user."""
    return await service.create_report(current_user, body)
