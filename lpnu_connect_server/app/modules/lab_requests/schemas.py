from datetime import datetime

from pydantic import BaseModel, Field

from app.shared.types import LabRequestStatus


class LabRequestCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    body: str = Field(..., min_length=1, max_length=4000)
    subject: str | None = Field(None, max_length=120)
    tech_stack: list[str] = Field(default_factory=list, description="Up to 20 tags")


class LabRequestUpdate(BaseModel):
    status: LabRequestStatus | None = None


class LabRequestResponse(BaseModel):
    id: str
    author_id: str
    title: str
    body: str
    subject: str | None = None
    tech_stack: list[str] = []
    status: LabRequestStatus = LabRequestStatus.OPEN
    created_at: datetime | None = None
    updated_at: datetime | None = None
