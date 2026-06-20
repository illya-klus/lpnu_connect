from fastapi import APIRouter, Depends, Query, status
from app.api.schemas.common import MessageResponse
from app.core.security.auth import CurrentUser, get_current_user
from app.db import get_db
from app.modules.posts.repository import PostRepository
from app.modules.posts.schemas import (
    CommentCreate, CommentResponse, LikeResponse,
    PostCreate, PostPatch, PostResponse,
)
from app.modules.posts.service import PostService

router = APIRouter()

def _get_service(db=Depends(get_db)) -> PostService:
    return PostService(PostRepository(db))

@router.get("", response_model=list[PostResponse])
async def list_posts(
    scope: str | None = Query(None),
    faculty: str | None = Query(None),
    community_id: str | None = Query(None),
    tags: list[str] | None = Query(None),
    search: str | None = Query(None, description="Search by text or tags"), # Нове поле
    limit: int = Query(20, ge=1, le=100),
    cursor: str | None = Query(None),
    current_user: CurrentUser = Depends(get_current_user),
    service: PostService = Depends(_get_service),
):
    return await service.list_posts(
        scope, faculty, community_id, tags, search, limit, cursor, current_user
    )

@router.post("", response_model=PostResponse, status_code=status.HTTP_201_CREATED)
async def create_post(
    body: PostCreate,
    current_user: CurrentUser = Depends(get_current_user),
    service: PostService = Depends(_get_service),
):
    return await service.create_post(current_user, body)

@router.patch("/{post_id}", response_model=PostResponse)
async def patch_post(
    post_id: str, body: PostPatch,
    current_user: CurrentUser = Depends(get_current_user),
    service: PostService = Depends(_get_service),
):
    return await service.update_post(post_id, current_user, body)

@router.get("/{post_id}", response_model=PostResponse)
async def get_post(
    post_id: str,
    current_user: CurrentUser = Depends(get_current_user),
    service: PostService = Depends(_get_service),
):
    return await service.get_post(post_id, current_user)

@router.delete("/{post_id}", response_model=MessageResponse)
async def delete_post(
    post_id: str,
    current_user: CurrentUser = Depends(get_current_user),
    service: PostService = Depends(_get_service),
):
    await service.delete_post(post_id, current_user)
    return {"message": "Post deleted"}

@router.post("/{post_id}/like", response_model=LikeResponse)
async def toggle_like(
    post_id: str,
    current_user: CurrentUser = Depends(get_current_user),
    service: PostService = Depends(_get_service),
):
    return await service.toggle_like(post_id, current_user)

@router.get("/{post_id}/comments", response_model=list[CommentResponse])
async def get_comments(
    post_id: str, limit: int = Query(50), cursor: str | None = Query(None),
    service: PostService = Depends(_get_service),
):
    return await service.get_comments(post_id, limit, cursor)

@router.get("/{post_id}/comments/{comment_id}", response_model=CommentResponse)
async def get_single_comment(
    post_id: str, comment_id: str,
    current_user: CurrentUser = Depends(get_current_user),
    service: PostService = Depends(_get_service),
):
    return await service.get_comment(post_id, comment_id, current_user)

@router.post("/{post_id}/comments", response_model=CommentResponse, status_code=status.HTTP_201_CREATED)
async def add_comment(
    post_id: str, body: CommentCreate,
    current_user: CurrentUser = Depends(get_current_user),
    service: PostService = Depends(_get_service),
):
    return await service.add_comment(post_id, current_user, body)

@router.delete("/{post_id}/comments/{comment_id}", response_model=MessageResponse)
async def delete_comment(
    post_id: str, comment_id: str,
    current_user: CurrentUser = Depends(get_current_user),
    service: PostService = Depends(_get_service),
):
    await service.delete_comment(post_id, comment_id, current_user)
    return {"message": "Comment deleted"}