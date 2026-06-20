from pydantic import BaseModel
from datetime import datetime

class NotificationSchema(BaseModel):
    id: int
    content: str
    type: str
    created_at: datetime

    class Config:
        from_attributes = True 