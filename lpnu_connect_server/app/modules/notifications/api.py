from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc, update, func  # Додали func
from app.db import get_db
from app.models.chat import Notification
from app.core.security.auth import get_current_user
from typing import List

router = APIRouter(tags=["notifications"])

# Отримати список останніх сповіщень
@router.get("/", response_model=List[dict])
async def get_notifications(
    db: AsyncSession = Depends(get_db),
    current_user = Depends(get_current_user),
    limit: int = 20  # Додали ліміт, щоб не перевантажувати фронт
):
    query = (
        select(Notification)
        .where(Notification.user_uid == current_user.uid)
        .order_by(desc(Notification.created_at))
        .limit(limit)
    )
    
    result = await db.execute(query)
    notifications = result.scalars().all()
    
    # Перетворюємо в список словників для зручності
    return [
        {
            "id": n.id,
            "content": n.content,
            "is_read": n.is_read,
            "type": n.type,
            "created_at": n.created_at,
            "chat_id": getattr(n, 'chat_id', None) # Беремо chat_id, який ми нещодавно додали
        } for n in notifications
    ]

# Отримати кількість непрочитаних 
@router.get("/unread-count")
async def get_unread_count(
    db: AsyncSession = Depends(get_db),
    current_user = Depends(get_current_user)
):
    query = (
        select(func.count(Notification.id))
        .where(Notification.user_uid == current_user.uid)
        .where(Notification.is_read == False)
    )
    result = await db.execute(query)
    count = result.scalar() or 0
    return {"unread_count": count}

# позначити всі як прочитані
@router.post("/read-all", status_code=status.HTTP_200_OK)
async def mark_all_as_read(
    db: AsyncSession = Depends(get_db),
    current_user = Depends(get_current_user) # Використовуємо залежність
):
    # Беремо UID вже з валідованого користувача
    current_user_uid = current_user.uid 

    try:
        query = (
            update(Notification)
            .where(Notification.user_uid == current_user_uid)
            .where(Notification.is_read == False)
            .values(is_read=True)
        )
        
        await db.execute(query)
        await db.commit()
        
        return {"status": "success", "message": "All notifications marked as read"}
        
    except Exception as e:
        await db.rollback()
        # Логуємо помилку для себе, а користувачу віддаємо загальний текст
        raise HTTPException(status_code=500, detail="Could not update notifications")
