from pydantic import BaseModel
from datetime import datetime
from typing import Optional, List
from enum import Enum

# 1. Схема для повідомлення (для списку або історії)
class MessageRead(BaseModel):
    id: int
    chat_id: int
    sender_uid: Optional[str] = None
    text: str
    msg_type: str
    file_url: Optional[str] = None
    reply_to_id: Optional[int] = None
    created_at: datetime
    is_read: bool

    class Config:
        from_attributes = True
        
# 2. Схема для останнього повідомлення в списку чатів
class LastMessageInfo(BaseModel):
    text: Optional[str]
    sender_uid: Optional[str]
    created_at: Optional[datetime]

# 3. Схема для списку розмов (те, що повертає /conversations)
class ConversationRead(BaseModel):
    chat_id: int
    type: str = "direct"
    name: Optional[str] = None
    interlocutor_uid: Optional[str] = None
    participant_uids: List[str] = []
    last_message: Optional[MessageRead] = None
    created_at: datetime
    unread_count: int = 0

    class Config:
        from_attributes = True

# 4. Схема для створення нового чату.
#    - `recipient_uid` (legacy / direct chat): single recipient.
#    - `recipient_uids` + optional `name`: group chat with 2+ recipients.
class ChatCreate(BaseModel):
    recipient_uid: Optional[str] = None
    recipient_uids: Optional[List[str]] = None
    name: Optional[str] = None

# 5. Схема для створення нового повідомлення
class MessageType(str, Enum):
    TEXT = "text"
    IMAGE = "image"
    FILE = "file"

# 6. Схема для створення повідомлення (через WebSocket)
class MessageCreate(BaseModel):
    text: str
    msg_type: MessageType = MessageType.TEXT #
    reply_to_id: Optional[int] = None     
    file_url: Optional[str] = None