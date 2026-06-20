from sqlalchemy.ext.asyncio import AsyncSession
from app.models.chat import Chat, ChatParticipant, ChatMessage, Notification
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from sqlalchemy import update, delete

class ChatRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create_chat(self, chat_type: str = "direct", name: str | None = None) -> Chat:
        new_chat = Chat(type=chat_type, name=name)
        self.db.add(new_chat)
        await self.db.flush()  # отримуємо ID без коміту
        return new_chat

    async def add_participants(self, chat_id: int, uids: list[str]):
        participants = [
            ChatParticipant(chat_id=chat_id, user_uid=uid) 
            for uid in uids
        ]
        self.db.add_all(participants)

    async def get_user_conversations(self, user_uid: str):
        query = (
            select(Chat)
            .join(ChatParticipant)
            .where(ChatParticipant.user_uid == user_uid)
            .options(
                selectinload(Chat.participants),
                selectinload(Chat.messages)
            )
        )
        result = await self.db.execute(query)
        return result.unique().scalars().all()

    async def mark_messages_as_read(self, chat_id: int, current_user_uid: str):
        await self.db.execute(
            update(ChatMessage)
            .where(ChatMessage.chat_id == chat_id)
            .where(ChatMessage.sender_uid != current_user_uid)
            .where(ChatMessage.is_read == False)
            .values(is_read=True)
        )

    async def clear_chat_notifications(self, chat_id: int, user_uid: str):
        await self.db.execute(
            delete(Notification)
            .where(Notification.user_uid == user_uid)
            .where(Notification.chat_id == chat_id)
            .where(Notification.type == "new_message")
        )

    async def get_participant_uids(self, chat_id: int) -> list[str]:
        result = await self.db.execute(
            select(ChatParticipant.user_uid).where(ChatParticipant.chat_id == chat_id)
        )
        return list(result.scalars().all())

    async def create_message(self, **kwargs) -> ChatMessage:
        new_msg = ChatMessage(**kwargs, is_read=False)
        self.db.add(new_msg)
        return new_msg

    async def create_notifications(self, notifications_data: list[dict]):
        notifications = [Notification(**data) for data in notifications_data]
        self.db.add_all(notifications)

    async def is_participant(self, chat_id: int, user_uid: str) -> bool:
        query = select(ChatParticipant).where(
            ChatParticipant.chat_id == chat_id,
            ChatParticipant.user_uid == user_uid
        )
        result = await self.db.execute(query)
        return result.scalar_one_or_none() is not None

    async def get_messages(self, chat_id: int, limit: int, offset: int):
        query = (
            select(ChatMessage)
            .where(ChatMessage.chat_id == chat_id)
            .order_by(ChatMessage.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        result = await self.db.execute(query)
        return result.scalars().all()

    async def get_chat_by_id(self, chat_id: int) -> Chat | None:
        result = await self.db.execute(select(Chat).where(Chat.id == chat_id))
        return result.scalar_one_or_none()

    async def delete_chat(self, chat: Chat):
        await self.db.delete(chat)