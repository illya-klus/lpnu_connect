from app.core.exceptions import ForbiddenError, NotFoundError
from app.core.security.auth import CurrentUser
from app.modules.posts.policies import (
    can_delete_comment,
    can_delete_post,
    can_edit_post,
    can_view_post,
)
from app.modules.posts.repository import PostRepository
from app.modules.posts.schemas import CommentCreate, PostCreate, PostPatch

class PostService:
    def __init__(self, repo: PostRepository):
        self.repo = repo

    async def create_post(self, current_user: CurrentUser, data: PostCreate) -> dict:
        payload = data.model_dump()
        payload["author_id"] = current_user.uid
        return await self.repo.create(payload)

    async def get_post(self, post_id: str, current_user: CurrentUser) -> dict:
        post = await self.repo.get(post_id, current_uid=current_user.uid)
        if not post: raise NotFoundError("Post not found")
        if not can_view_post(post, current_user): raise NotFoundError("Post not found")
        return post

    async def list_posts(
        self, scope: str | None, faculty: str | None, community_id: str | None,
        tags: list[str] | None, search: str | None, limit: int,
        cursor_id: str | None, current_user: CurrentUser,
    ) -> list[dict]:
        posts = await self.repo.list_posts(
            current_user.uid, scope, faculty, community_id, tags, search, limit, cursor_id
        )
        return [p for p in posts if can_view_post(p, current_user)]

    async def toggle_like(self, post_id: str, current_user: CurrentUser) -> dict:
        post = await self.repo.get(post_id, current_uid=current_user.uid)
        if not post or not can_view_post(post, current_user): raise NotFoundError("Post not found")
        
        liked = await self.repo.is_liked(post_id, current_user.uid)
        if liked:
            count = await self.repo.remove_like(post_id, current_user.uid)
            return {"liked": False, "like_count": count}
        
        count = await self.repo.add_like(post_id, current_user.uid)
        # POC-48: Надсилаємо сповіщення про лайк
        await self.repo.create_notification(
            user_id=post["author"]["uid"], 
            sender_id=current_user.uid, 
            n_type="like", 
            post_id=post_id
        )
        return {"liked": True, "like_count": count}

    async def add_comment(self, post_id: str, current_user: CurrentUser, data: CommentCreate) -> dict:
        post = await self.repo.get(post_id, current_uid=current_user.uid)
        if not post: raise NotFoundError("Post not found")
        
        comment = await self.repo.add_comment(post_id, {"author_id": current_user.uid, "text": data.text})
        # POC-49: Надсилаємо сповіщення про коментар
        await self.repo.create_notification(
            user_id=post["author"]["uid"], 
            sender_id=current_user.uid, 
            n_type="comment", 
            post_id=post_id
        )
        return comment

    # ... (решта методів: get_comment, delete_comment і т.д. залишаються без змін)
    async def update_post(self, post_id: str, current_user: CurrentUser, data: PostPatch) -> dict:
        post = await self.repo.get(post_id, current_uid=current_user.uid)
        if not post: raise NotFoundError("Post not found")
        if not can_edit_post(post, current_user): raise ForbiddenError("Forbidden")
        return await self.repo.update(post_id, data.model_dump(exclude_unset=True))

    async def delete_post(self, post_id: str, current_user: CurrentUser) -> None:
        post = await self.repo.get(post_id, current_uid=current_user.uid)
        if not post: raise NotFoundError("Post not found")
        if not can_delete_post(post, current_user): raise ForbiddenError("Forbidden")
        await self.repo.delete(post_id)

    async def get_comments(self, post_id: str, limit: int, cursor_id: str | None) -> list[dict]:
        if not await self.repo.get(post_id): raise NotFoundError("Post not found")
        return await self.repo.get_comments(post_id, limit, cursor_id)

    async def get_comment(self, post_id: str, comment_id: str, current_user: CurrentUser) -> dict:
        if not await self.repo.get(post_id): raise NotFoundError("Post not found")
        comment = await self.repo.get_comment(post_id, comment_id)
        if not comment or (comment.get("is_hidden") and current_user.role != "admin"):
            raise NotFoundError("Comment not found")
        return comment

    async def delete_comment(self, post_id: str, comment_id: str, current_user: CurrentUser) -> None:
        comment = await self.repo.get_comment(post_id, comment_id)
        if not comment or not can_delete_comment(comment, current_user):
            raise ForbiddenError("Forbidden")
        await self.repo.delete_comment(post_id, comment_id)