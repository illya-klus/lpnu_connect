from __future__ import annotations  # Цей рядок має бути першим!

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import and_, delete, func, literal, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.community import Community
from app.models.post import Post, PostComment, PostLike
from app.models.user import User
from app.models.chat import Notification  # Правильний імпорт моделі сповіщень


class PostRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    # --- Notifications ---
    async def create_notification(self, user_id: str, sender_id: str, n_type: str, post_id: str):
        if user_id == sender_id:
            return
        
        content_map = {
            "like": "комусь сподобався ваш допис",
            "comment": "хтось прокоментував ваш допис"
        }
        
        notification = Notification(
            user_uid=user_id,
            sender_id=sender_id,
            type=n_type,
            post_id=post_id,
            content=content_map.get(n_type, "Нова подія"),
            is_read=False
        )
        self.db.add(notification)
        await self.db.commit()

    # --- Posts ---
    async def create(self, data: dict) -> dict:
        now = datetime.now(timezone.utc)
        post = Post(
            id=str(uuid4()),
            author_id=data["author_id"],
            text=data["text"],
            tags=list(data.get("tags") or []),
            scope=data.get("scope") or "global",
            faculty=data.get("faculty"),
            group=data.get("group"),
            community_id=data.get("community_id"),
            image_url=data.get("image_url"),
            like_count=0,
            comment_count=0,
            is_hidden=False,
            created_at=now,
            updated_at=now,
        )
        self.db.add(post)
        await self.db.commit()
        await self.db.refresh(post)
        return await self.get(post.id)

    async def get(self, post_id: str, current_uid: str | None = None) -> dict | None:
        like_exists = (
            select(PostLike.id).where(
                (PostLike.post_id == Post.id) & (PostLike.user_id == current_uid)
            ).exists().label("is_liked_by_me")
            if current_uid
            else literal(False).label("is_liked_by_me")
        )

        q = (
            select(Post, User, Community, like_exists)
            .join(User, Post.author_id == User.uid)
            .outerjoin(Community, Post.community_id == Community.id)
            .where(Post.id == post_id)
        )
        res = await self.db.execute(q)
        row = res.one_or_none()
        if not row:
            return None

        post_obj, user_obj, community_obj, is_liked = row
        return self._format_post(post_obj, user_obj, is_liked, community_obj)

    async def list_posts(
        self,
        current_uid: str,
        scope: str | None = None,
        faculty: str | None = None,
        community_id: str | None = None,
        tags: list[str] | None = None,
        search: str | None = None,
        limit: int = 20,
        cursor_id: str | None = None,
    ) -> list[dict]:
        like_exists = select(PostLike.id).where(
            (PostLike.post_id == Post.id) & (PostLike.user_id == current_uid)
        ).exists().label("is_liked_by_me")

        q = (
            select(Post, User, Community, like_exists)
            .join(User, Post.author_id == User.uid)
            .outerjoin(Community, Post.community_id == Community.id)
            .order_by(Post.created_at.desc().nullslast(), Post.id.desc())
        )

        conds = []
        if scope: conds.append(Post.scope == scope)
        if faculty: conds.append(Post.faculty == faculty)
        if community_id: conds.append(Post.community_id == community_id)
        if tags: conds.append(Post.tags.op("&&")(tags))
        if search:
            search_pattern = f"%{search}%"
            conds.append((Post.text.ilike(search_pattern)) | (Post.tags.any(search)))

        if conds: q = q.where(and_(*conds))

        if cursor_id:
            cur = await self.db.execute(select(Post).where(Post.id == cursor_id))
            cur_post = cur.scalar_one_or_none()
            if cur_post and cur_post.created_at:
                q = q.where((Post.created_at < cur_post.created_at) | ((Post.created_at == cur_post.created_at) & (Post.id < cur_post.id)))

        res = await self.db.execute(q.limit(limit))
        return [self._format_post(p, u, l, c) for p, u, c, l in res.all()]

    async def is_liked(self, post_id: str, uid: str) -> bool:
        res = await self.db.execute(select(PostLike.id).where((PostLike.post_id == post_id) & (PostLike.user_id == uid)))
        return res.scalar_one_or_none() is not None

    async def add_like(self, post_id: str, uid: str) -> int:
        now = datetime.now(timezone.utc)
        like = PostLike(id=str(uuid4()), post_id=post_id, user_id=uid, created_at=now)
        self.db.add(like)
        await self.db.execute(update(Post).where(Post.id == post_id).values(like_count=Post.like_count + 1))
        await self.db.commit()
        res = await self.db.execute(select(Post.like_count).where(Post.id == post_id))
        return int(res.scalar_one())

    async def remove_like(self, post_id: str, uid: str) -> int:
        await self.db.execute(delete(PostLike).where((PostLike.post_id == post_id) & (PostLike.user_id == uid)))
        await self.db.execute(update(Post).where(Post.id == post_id).values(like_count=func.greatest(Post.like_count - 1, 0)))
        await self.db.commit()
        res = await self.db.execute(select(Post.like_count).where(Post.id == post_id))
        return int(res.scalar_one())

    async def add_comment(self, post_id: str, data: dict) -> dict:
        now = datetime.now(timezone.utc)
        comment = PostComment(id=str(uuid4()), post_id=post_id, author_id=data["author_id"], text=data["text"], created_at=now)
        self.db.add(comment)
        await self.db.execute(update(Post).where(Post.id == post_id).values(comment_count=Post.comment_count + 1))
        await self.db.commit()
        # Re-fetch with the author join so the response has the user's name/avatar.
        return await self.get_comment(post_id, comment.id) or self._comment_to_dict(comment)

    async def get_comments(self, post_id: str, limit: int = 50, cursor_id: str | None = None) -> list[dict]:
        q = (
            select(PostComment, User)
            .join(User, PostComment.author_id == User.uid)
            .where(PostComment.post_id == post_id)
            .order_by(PostComment.created_at.asc(), PostComment.id.asc())
        )
        if cursor_id:
            cur = await self.db.execute(select(PostComment).where(PostComment.id == cursor_id))
            c = cur.scalar_one_or_none()
            if c:
                q = q.where(
                    (PostComment.created_at > c.created_at)
                    | ((PostComment.created_at == c.created_at) & (PostComment.id > c.id))
                )
        res = await self.db.execute(q.limit(limit))
        return [self._comment_to_dict(c, u) for c, u in res.all()]

    async def get_comment(self, post_id: str, comment_id: str) -> dict | None:
        res = await self.db.execute(
            select(PostComment, User)
            .join(User, PostComment.author_id == User.uid)
            .where((PostComment.post_id == post_id) & (PostComment.id == comment_id))
        )
        row = res.one_or_none()
        if not row:
            return None
        c, u = row
        return self._comment_to_dict(c, u)

    async def delete_comment(self, post_id: str, comment_id: str) -> None:
        await self.db.execute(delete(PostComment).where((PostComment.post_id == post_id) & (PostComment.id == comment_id)))
        await self.db.execute(update(Post).where(Post.id == post_id).values(comment_count=func.greatest(Post.comment_count - 1, 0)))
        await self.db.commit()

    async def update(self, post_id: str, data: dict) -> dict | None:
        allowed = {"text", "tags", "scope", "faculty", "group", "community_id", "image_url", "is_hidden"}
        values = {k: v for k, v in data.items() if k in allowed}
        if values:
            values["updated_at"] = datetime.now(timezone.utc)
            await self.db.execute(update(Post).where(Post.id == post_id).values(**values))
            await self.db.commit()
        return await self.get(post_id)

    async def delete(self, post_id: str) -> None:
        await self.db.execute(delete(Post).where(Post.id == post_id))
        await self.db.commit()

    def _format_post(self, post: Post, user: User, is_liked: bool, community: Community | None = None) -> dict:
        return {
            "id": post.id, "author_id": post.author_id, "text": post.text,
            "tags": post.tags or [], "scope": post.scope,
            "faculty": post.faculty, "group": post.group,
            "community_id": post.community_id,
            "community_name": community.name if community else None,
            "image_url": post.image_url, "like_count": post.like_count, "comment_count": post.comment_count,
            "is_hidden": post.is_hidden, "is_liked_by_me": is_liked,
            "created_at": post.created_at, "updated_at": post.updated_at,
            "author": {"uid": user.uid, "name": user.name, "avatar_url": user.avatar_url},
        }

    def _comment_to_dict(self, c: PostComment, user: User | None = None) -> dict:
        return {
            "id": c.id,
            "post_id": c.post_id,
            "author_id": c.author_id,
            "author": (
                {"uid": user.uid, "name": user.name, "avatar_url": user.avatar_url}
                if user
                else None
            ),
            "text": c.text,
            "is_hidden": c.is_hidden,
            "created_at": c.created_at,
        }