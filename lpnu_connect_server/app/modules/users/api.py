from fastapi import APIRouter, Depends, Query, File, UploadFile, HTTPException, status

from app.core.security.auth import CurrentUser, get_current_user
from app.db import get_db
from app.modules.users.repository import UserRepository
from app.modules.users.schemas import ProfileUpdate, UserPublicProfile, UserSearchResult
from app.modules.users.service import UserService

router = APIRouter()
MAX_FILE_SIZE = 5 * 1024 * 1024  # 5 МБ у байтах
ALLOWED_FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"]

def _get_service(db=Depends(get_db)) -> UserService:
    return UserService(UserRepository(db))


@router.get("/search", response_model=list[UserSearchResult])
async def search_users(
    faculty: str | None = Query(None),
    course: int | None = Query(None, ge=1, le=6),
    group: str | None = Query(None),
    q: str | None = Query(None, description="Name search"),
    limit: int = Query(20, ge=1, le=100),
    current_user: CurrentUser = Depends(get_current_user),
    service: UserService = Depends(_get_service),
):
    return await service.search(faculty, course, group, q, limit)


@router.get("/me", response_model=UserPublicProfile)
async def get_own_profile(
    current_user: CurrentUser = Depends(get_current_user),
    service: UserService = Depends(_get_service),
):
    return await service.get_profile(current_user.uid, viewer=current_user)


@router.patch("/me", response_model=UserPublicProfile)
async def update_own_profile(
    body: ProfileUpdate,
    current_user: CurrentUser = Depends(get_current_user),
    service: UserService = Depends(_get_service),
):
    return await service.update_profile(current_user, body)


@router.get("/{uid}", response_model=UserPublicProfile)
async def get_user_profile(
    uid: str,
    current_user: CurrentUser = Depends(get_current_user),
    service: UserService = Depends(_get_service),
):
    return await service.get_profile(uid, viewer=current_user)


@router.post("/me/avatar", summary="Upload and validate user avatar")
async def upload_avatar(
    file: UploadFile = File(...),
    current_user: CurrentUser = Depends(get_current_user),
):

    if file.content_type not in ALLOWED_FILE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid file type. Allowed types are: {', '.join(ALLOWED_FILE_TYPES)}"
        )

    file_bytes = await file.read()
    if len(file_bytes) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File is too large. Maximum allowed size is {MAX_FILE_SIZE / (1024 * 1024)} MB."
        )
    await file.seek(0)

    fake_url = f"/uploads/avatars/{current_user.uid}/{file.filename}"

    return {
        "message": "File is valid and ready to be saved!",
        "filename": file.filename,
        "content_type": file.content_type,
        "size_bytes": len(file_bytes),
        "avatar_url": fake_url
    }