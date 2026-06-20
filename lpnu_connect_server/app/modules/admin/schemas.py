from pydantic import BaseModel
from typing import Generic, TypeVar
from app.shared.types import ReportStatus

T = TypeVar("T")

class UpdateReportStatus(BaseModel):
    status: ReportStatus
    notes: str | None = None

class BanUserRequest(BaseModel):
    reason: str | None = None

# 3. Нова схема для пагінації
class PaginatedResponse(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    limit: int
    pages: int