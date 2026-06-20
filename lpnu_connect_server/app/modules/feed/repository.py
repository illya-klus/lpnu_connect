from __future__ import annotations

from sqlalchemy import literal, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.community import Community, CommunityMember
from app.models.post import Post, PostLike
from app.models.user import User


def _format(p: Post, u: User, is_liked: bool, community: Community | None = None) -> dict:
    return {
        "id": p.id,
        "author_id": p.author_id,
        "author": {
            "uid": u.uid,
            "name": u.name,
            "avatar_url": u.avatar_url,
        },
        "text": p.text,
        "tags": p.tags or [],
        "scope": p.scope,
        "faculty": p.faculty,
        "group": p.group,
        "community_id": p.community_id,
        "community_name": community.name if community else None,
        "image_url": p.image_url,
        "like_count": p.like_count,
        "comment_count": p.comment_count,
        "is_hidden": p.is_hidden,
        "is_liked_by_me": bool(is_liked),
        "created_at": p.created_at,
        "updated_at": p.updated_at,
    }


def _like_col(current_uid: str | None):
    if current_uid:
        return (
            select(PostLike.id)
            .where((PostLike.post_id == Post.id) & (PostLike.user_id == current_uid))
            .exists()
            .label("is_liked_by_me")
        )
    return literal(False).label("is_liked_by_me")


def _apply_cursor(q, db_post):
    return q.where(
        (Post.created_at < db_post.created_at)
        | ((Post.created_at == db_post.created_at) & (Post.id < db_post.id))
    )


class FeedRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def _get_cursor_post(self, cursor_id: str | None) -> Post | None:
        if not cursor_id:
            return None
        res = await self.db.execute(select(Post).where(Post.id == cursor_id))
        cur = res.scalar_one_or_none()
        return cur if cur and cur.created_at else None

    async def get_posts_by_scope(
        self,
        scope: str,
        faculty: str | None = None,
        community_ids: list[str] | None = None,
        limit: int = 20,
        cursor_id: str | None = None,
        current_uid: str | None = None,
    ) -> list[dict]:
        q = (
            select(Post, User, Community, _like_col(current_uid))
            .join(User, Post.author_id == User.uid)
            .outerjoin(Community, Post.community_id == Community.id)
            .order_by(Post.created_at.desc().nullslast(), Post.id.desc())
        )
        if scope == "global":
            q = q.where(Post.scope == "global")
        elif scope == "faculty" and faculty:
            q = q.where(Post.faculty == faculty)

        cur_post = await self._get_cursor_post(cursor_id)
        if cur_post:
            q = _apply_cursor(q, cur_post)

        res = await self.db.execute(q.limit(limit))
        return [_format(p, u, lk, c) for p, u, c, lk in res.all()]

    async def get_community_posts(
        self,
        community_ids: list[str],
        limit: int = 20,
        cursor_id: str | None = None,
        current_uid: str | None = None,
    ) -> list[dict]:
        if not community_ids:
            return []
        q = (
            select(Post, User, Community, _like_col(current_uid))
            .join(User, Post.author_id == User.uid)
            .outerjoin(Community, Post.community_id == Community.id)
            .where(Post.community_id.in_(community_ids))
            .order_by(Post.created_at.desc().nullslast(), Post.id.desc())
        )
        cur_post = await self._get_cursor_post(cursor_id)
        if cur_post:
            q = _apply_cursor(q, cur_post)

        res = await self.db.execute(q.limit(limit))
        return [_format(p, u, lk, c) for p, u, c, lk in res.all()]

    async def get_user_community_ids(self, uid: str) -> list[str]:
        res = await self.db.execute(
            select(CommunityMember.community_id).where(CommunityMember.user_id == uid)
        )
        return [x for x in res.scalars().all()]
