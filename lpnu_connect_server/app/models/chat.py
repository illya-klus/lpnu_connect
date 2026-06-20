from __future__ import annotations
from datetime import datetime
from sqlalchemy import ForeignKey, String, Text, DateTime, func, Integer
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.models.base import Base
from typing import Optional

class Chat(Base):
    __tablename__ = "chats"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    # "direct" = 1-to-1, "group" = 3+ participants with a name.
    type: Mapped[str] = mapped_column(String(20), default="direct")
    # Optional title for group chats. Null for direct chats (the UI shows the
    # interlocutor's name instead).
    name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    # Зв'язки (щоб легко діставати повідомлення та учасників)
    messages: Mapped[list["ChatMessage"]] = relationship(back_populates="chat", cascade="all, delete-orphan")
    participants: Mapped[list["ChatParticipant"]] = relationship(back_populates="chat", cascade="all, delete-orphan")

class ChatParticipant(Base):
    __tablename__ = "chat_participants"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    chat_id: Mapped[int] = mapped_column(ForeignKey("chats.id", ondelete="CASCADE"))
    user_uid: Mapped[str] = mapped_column(ForeignKey("users.uid", ondelete="CASCADE"))

    # Зв'язки
    chat: Mapped["Chat"] = relationship(back_populates="participants")

class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    chat_id: Mapped[int] = mapped_column(ForeignKey("chats.id", ondelete="CASCADE"))
    sender_uid: Mapped[str | None] = mapped_column(
        ForeignKey("users.uid", ondelete="SET NULL"), 
        nullable=True
    )
    
    text: Mapped[str] = mapped_column(Text)
    
    msg_type: Mapped[str] = mapped_column(String(20), default="text") # text, image, file
    file_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    reply_to_id: Mapped[Optional[int | None]] = mapped_column(
        ForeignKey("chat_messages.id", ondelete="SET NULL"), 
        nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    is_read: Mapped[bool] = mapped_column(default=False)
    

    chat: Mapped["Chat"] = relationship(back_populates="messages")
    replied_to: Mapped[Optional["ChatMessage"]] = relationship(remote_side=[id])

class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_uid: Mapped[str] = mapped_column(ForeignKey("users.uid", ondelete="CASCADE"), index=True)
    sender_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True) # Хто лайкнув/написав
    
    chat_id: Mapped[Optional[int]] = mapped_column(ForeignKey("chats.id", ondelete="CASCADE"), nullable=True)
    post_id: Mapped[Optional[str]] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"), nullable=True) # Додали для постів
    
    content: Mapped[str] = mapped_column(Text) # Текст сповіщення
    is_read: Mapped[bool] = mapped_column(default=False)
    type: Mapped[str] = mapped_column(String(50), default="new_message") # like, comment, new_message
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())