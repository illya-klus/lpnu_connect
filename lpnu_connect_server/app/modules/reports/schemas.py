from datetime import datetime

from pydantic import BaseModel, Field

from app.shared.types import ReportEntityType, ReportStatus


class ReportCreate(BaseModel):
    entity_type: ReportEntityType
    entity_id: str
    reason: str = Field(..., min_length=5, max_length=500)


class ReportResponse(BaseModel):
    id: str
    entity_type: ReportEntityType
    entity_id: str
    reason: str
    reporter_id: str
    status: ReportStatus = ReportStatus.PENDING
    notes: str | None = None
    created_at: datetime | None = None
