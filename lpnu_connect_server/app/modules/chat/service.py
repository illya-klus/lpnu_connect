from app.modules.chat.repository import ChatRepository
from app.modules.chat.manager import manager
from .schemas import MessageCreate

class ChatService:
    def __init__(self, repo, manager):
            self.repo = repo            
            self.manager = manager
    async def start_new_conversation(
        self,
        sender_uid: str,
        recipient_uid: str | None = None,
        recipient_uids: list[str] | None = None,
        name: str | None = None,
    ):
        # Normalize recipients: prefer the explicit list, otherwise wrap the
        # single recipient. Skip duplicates and never include the sender.
        raw = recipient_uids or ([recipient_uid] if recipient_uid else [])
        recipients = [uid for uid in dict.fromkeys(raw) if uid and uid != sender_uid]
        if not recipients:
            raise ValueError("At least one recipient is required")

        chat_type = "group" if len(recipients) >= 2 else "direct"
        try:
            chat = await self.repo.create_chat(
                chat_type=chat_type,
                name=name if chat_type == "group" else None,
            )
            await self.repo.add_participants(chat.id, [sender_uid, *recipients])
            await self.repo.db.commit()
            return chat
        except Exception:
            await self.repo.db.rollback()
            raise

    async def get_conversations_list(self, current_user_uid: str):
        chats = await self.repo.get_user_conversations(current_user_uid)
        
        response_data = []
        for chat in chats:
            # Логіка пошуку останнього повідомлення
            last_msg = None
            if chat.messages:
                last_msg = sorted(chat.messages, key=lambda m: m.created_at, reverse=True)[0]
            
            # Логіка підрахунку непрочитаних
            unread_count = sum(1 for m in chat.messages if not m.is_read and m.sender_uid != current_user_uid)

            # All participants (including self) and the 1-on-1 interlocutor.
            participant_uids = [p.user_uid for p in chat.participants]
            interlocutor = next(
                (uid for uid in participant_uids if uid != current_user_uid), None
            )

            response_data.append({
                "chat_id": chat.id,
                "type": chat.type or "direct",
                "name": chat.name,
                "interlocutor_uid": interlocutor,
                "participant_uids": participant_uids,
                "last_message": last_msg,
                "created_at": chat.created_at,
                "unread_count": unread_count,
            })

        # Сортування
        response_data.sort(
            key=lambda x: (x["last_message"].created_at if x["last_message"] else x["created_at"]), 
            reverse=True
        )
        return response_data

    async def read_all_chat_messages(self, chat_id: int, user_uid: str):
        try:
            # Робота з БД через репозиторій
            await self.repo.mark_messages_as_read(chat_id, user_uid)
            await self.repo.clear_chat_notifications(chat_id, user_uid)
            
            await self.repo.db.commit()

            # Сповіщення через WebSocket 
            await self.manager.broadcast({
                "type": "messages_read",
                "chat_id": chat_id,
                "reader_uid": user_uid
            })
            
            return {"status": "ok"}
        except Exception as e:
            await self.repo.db.rollback()
            raise e

    async def send_new_message(self, chat_id: int, sender_uid: str, message_in: MessageCreate):
        # Перевірка доступу
        all_participants = await self.repo.get_participant_uids(chat_id)
        if sender_uid not in all_participants:
            raise ValueError("Forbidden: Not a member")

        recipients = [uid for uid in all_participants if uid != sender_uid]

        try:
            # Створення повідомлення
            new_msg = await self.repo.create_message(
                chat_id=chat_id,
                sender_uid=sender_uid,
                text=message_in.text,
                msg_type=message_in.msg_type,
                file_url=message_in.file_url,
                reply_to_id=message_in.reply_to_id
            )
            await self.repo.db.flush() # щоб отримати ID та created_at

            # Формування сповіщень
            if recipients:
                preview = "Надіслав(ла) файл" if message_in.msg_type != "text" else message_in.text
                preview = f"{preview[:30]}..."
                
                notifications_data = [{
                    "user_uid": uid,
                    "chat_id": chat_id,
                    "content": f"Нове повідомлення: {preview}",
                    "type": "new_message"
                } for uid in recipients]
                
                await self.repo.create_notifications(notifications_data)

                await self.repo.db.commit()
                await self.repo.db.refresh(new_msg)

                # WebSocket розсилка — type must be "new_message" so the
                # ChatArea / Inbox can recognize it as a live message and
                # append it to the open conversation. NotificationContext
                # uses the same event for the unread counter / toast.
                ws_data = {
                    "type": "new_message",
                    "chat_id": chat_id,
                    "notification_preview": preview,
                    "message": {
                        "id": new_msg.id,
                        "chat_id": chat_id,
                        "text": new_msg.text,
                        "sender_uid": sender_uid,
                        "created_at": new_msg.created_at.isoformat(),
                        "msg_type": new_msg.msg_type,
                        "is_read": False,
                    },
                }
                for uid in recipients:
                    await self.manager.send_personal_message(ws_data, uid)
            else:
                await self.repo.db.commit()
                await self.repo.db.refresh(new_msg)

            return new_msg

        except Exception as e:
            await self.repo.db.rollback()
            raise e

    async def get_chat_history(self, chat_id: int, user_uid: str, limit: int, offset: int):
        # Використовуємо метод репозиторію для перевірки
        if not await self.repo.is_participant(chat_id, user_uid):
            raise ValueError("Access denied")

        return await self.repo.get_messages(chat_id, limit, offset)

    async def delete_conversation(self, chat_id: int, user_uid: str):
        # Шукаємо чат
        chat = await self.repo.get_chat_by_id(chat_id)
        if not chat:
            raise ValueError("Chat not found")

        # Перевірка доступу 
        if not await self.repo.is_participant(chat_id, user_uid):
            raise PermissionError("Access denied")

        try:
            #Видалення
            await self.repo.delete_chat(chat)
            await self.repo.db.commit()
        except Exception as e:
            await self.repo.db.rollback()
            raise e

    async def handle_typing_event(self, chat_id: int, user_uid: str, is_typing: bool):
        # Знаходимо отримувачів через репозиторій
        all_uids = await self.repo.get_participant_uids(chat_id)
        recipients = [uid for uid in all_uids if uid != user_uid]

        # Розсилаємо статус через менеджер
        for uid in recipients:
            await self.manager.send_personal_message({
                "type": "user_typing",
                "chat_id": chat_id,
                "user_uid": user_uid,
                "is_typing": is_typing
            }, uid)