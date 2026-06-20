import json
from typing import List
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query, status, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from fastapi.security import HTTPBearer

from app.db import get_db
from app.modules.chat.manager import manager
from app.core.security.auth import _decode_jwt, get_current_user

from .schemas import ConversationRead, ChatCreate, MessageCreate, MessageRead
from .repository import ChatRepository
from .service import ChatService

router = APIRouter()
security = HTTPBearer()

#Вебсокет для реального часу
@router.websocket("/ws/{chat_id}/{user_uid}")
async def chat_endpoint(
    websocket: WebSocket, 
    chat_id: int, 
    user_uid: str,
    token: str = Query(None),
    db: AsyncSession = Depends(get_db) 
):
    repo = ChatRepository(db)
    service = ChatService(repo, manager)

    # 1Перевірка токена та прав (можна винести в окремий метод сервісу)
    if not token or not await repo.is_participant(chat_id, user_uid):
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    # Реєстрація
    await manager.connect(websocket, user_uid)
    
    try:
        while True:
            data = await websocket.receive_text()
            message_data = json.loads(data)
            
            # 3. Викликаємо сервіс для обробки подій
            if message_data.get("type") == "typing":
                await service.handle_typing_event(
                    chat_id=chat_id, 
                    user_uid=user_uid, 
                    is_typing=message_data.get("is_typing", False)
                )
            
    except WebSocketDisconnect:
        manager.disconnect(user_uid)
    except Exception:
        manager.disconnect(user_uid)

# Глобальний сокет для сповіщень, який працює на всіх сторінках фронтенду
@router.websocket("/ws/notifications")
async def global_notifications_endpoint(
    websocket: WebSocket, 
    token: str = Query(None),
    db: AsyncSession = Depends(get_db) 
):
    if not token:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    
    try:
        # Валідація токена у твоєму стилі
        claims = _decode_jwt(token)
        current_user_uid = str(claims.get("sub"))
        
        if not current_user_uid:
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return
            
    except Exception:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    # Підключаємо користувача до менеджера за його UID
    await manager.connect(websocket, current_user_uid)
    
    try:
        while True:
            # Просто підтримуємо зв'язок
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(current_user_uid)


#ендпоінт для створення чатів
@router.post("/conversations", status_code=status.HTTP_201_CREATED)
async def start_conversation(
    payload: ChatCreate,
    current_user = Depends(get_current_user), # Використовуй готовий Depends!
    db: AsyncSession = Depends(get_db)
):
    # Ініціалізуємо шари
    repo = ChatRepository(db)
    service = ChatService(repo, manager)
    
    try:
        new_chat = await service.start_new_conversation(
            sender_uid=current_user.uid,
            recipient_uid=payload.recipient_uid,
            recipient_uids=payload.recipient_uids,
            name=payload.name,
        )
        return {
            "chat_id": new_chat.id,
            "type": new_chat.type,
            "name": new_chat.name,
            "message": "Started successfully",
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Could not create chat: {str(e)}")

# Ендпоінт для отримання списку чатів користувача з останніми повідомленнями 
@router.get("/conversations", response_model=List[ConversationRead])
async def list_conversations(
    current_user = Depends(get_current_user), # Вся магія з токеном тепер тут
    db: AsyncSession = Depends(get_db)
):
    repo = ChatRepository(db)
    service = ChatService(repo, manager)
    
    return await service.get_conversations_list(current_user.uid)


# Ендпоінт для позначення всіх повідомлень у чаті як прочитаних 
@router.post("/conversations/{chat_id}/read-all")
async def mark_chat_as_read(
    chat_id: int,
    current_user = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    repo = ChatRepository(db)
    service = ChatService(repo, manager) 
    
    try:
        return await service.read_all_chat_messages(chat_id, current_user.uid)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# Ендпоінт для надсилання повідомлення 
@router.post("/conversations/{chat_id}/messages", 
             response_model=MessageRead, 
             status_code=status.HTTP_201_CREATED)
async def send_message(
    chat_id: int,
    message_in: MessageCreate,
    db: AsyncSession = Depends(get_db),
    current_user = Depends(get_current_user)
):
    repo = ChatRepository(db)
    service = ChatService(repo, manager)
    
    try:
        return await service.send_new_message(chat_id, current_user.uid, message_in)
    except ValueError:
        raise HTTPException(status_code=403, detail="You are not a member of this conversation")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Server error: {str(e)}")

# Ендпоінт для отримання історії повідомлень у чаті
@router.get("/conversations/{chat_id}/messages", response_model=List[MessageRead])
async def get_message_history(
    chat_id: int,
    limit: int = 50,
    offset: int = 0,
    db: AsyncSession = Depends(get_db),
    current_user = Depends(get_current_user)
):
    repo = ChatRepository(db)
    service = ChatService(repo, manager)
    
    try:
        return await service.get_chat_history(chat_id, current_user.uid, limit, offset)
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e))

# Ендпоінт для видалення розмови (тільки для учасників)
@router.delete("/conversations/{chat_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation(
    chat_id: int,
    current_user = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    repo = ChatRepository(db)
    service = ChatService(repo, manager)
    
    try:
        await service.delete_conversation(chat_id, current_user.uid)
        return None
    except ValueError:
        raise HTTPException(status_code=404, detail="Чат не знайдено")
    except PermissionError:
        raise HTTPException(status_code=403, detail="Ви не є учасником цього чату")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))