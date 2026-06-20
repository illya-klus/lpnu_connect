from datetime import datetime

from pydantic import BaseModel, Field

from app.shared.types import CalendarItemKind


class CalendarItemCreate(BaseModel):
    kind: CalendarItemKind
    title: str = Field(..., min_length=2, max_length=200)
    description: str = Field("", max_length=4000)
    starts_at: datetime
    ends_at: datetime | None = None
    location: str | None = Field(None, max_length=200)


class CalendarItemPatch(BaseModel):
    title: str | None = Field(None, min_length=2, max_length=200)
    description: str | None = Field(None, max_length=4000)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    location: str | None = Field(None, max_length=200)
    pinned: bool | None = None


class CalendarItemResponse(BaseModel):
    id: str
    author_id: str
    kind: CalendarItemKind
    title: str
    description: str = ""
    starts_at: datetime
    ends_at: datetime | None = None
    location: str | None = None
    pinned: bool = False
    created_at: datetime | None = None
    updated_at: datetime | None = None
