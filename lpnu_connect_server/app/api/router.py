from fastapi import APIRouter

from app.modules.admin.api import router as admin_router
from app.modules.auth.api import router as auth_router
from app.modules.calendar.api import router as calendar_router
from app.modules.communities.api import router as communities_router
from app.modules.feed.api import router as feed_router
from app.modules.lab_requests.api import router as lab_requests_router
from app.modules.posts.api import router as posts_router
from app.modules.reports.api import router as reports_router
from app.modules.users.api import router as users_router
from app.modules.chat.api import router as chat_router
from app.modules.notifications.api import router as notification_router

api_router = APIRouter()

api_router.include_router(auth_router, prefix="/auth", tags=["auth"])
api_router.include_router(users_router, prefix="/users", tags=["users"])
api_router.include_router(posts_router, prefix="/posts", tags=["posts"])
api_router.include_router(communities_router, prefix="/communities", tags=["communities"])
api_router.include_router(reports_router, prefix="/reports", tags=["reports"])
api_router.include_router(admin_router, prefix="/admin", tags=["admin"])
api_router.include_router(feed_router, prefix="/feed", tags=["feed"])
api_router.include_router(
    lab_requests_router, prefix="/lab-requests", tags=["lab-requests"]
)
api_router.include_router(calendar_router, prefix="/calendar", tags=["calendar"])
api_router.include_router(chat_router, prefix="/chat", tags=["chat"])
api_router.include_router(notification_router, prefix="/notifications", tags=["notifications"])
