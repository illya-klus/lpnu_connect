from app.core.security.auth import CurrentUser
from app.modules.feed.repository import FeedRepository


class FeedService:
    def __init__(self, repo: FeedRepository):
        self.repo = repo

    async def get_feed(
        self,
        current_user: CurrentUser,
        scope: str,
        limit: int,
        cursor_id: str | None,
    ) -> tuple[list[dict], str | None]:
        uid = current_user.uid
        if scope == "communities":
            community_ids = await self.repo.get_user_community_ids(uid)
            posts = await self.repo.get_community_posts(
                community_ids, limit + 1, cursor_id, current_uid=uid
            )
        elif scope == "faculty":
            posts = await self.repo.get_posts_by_scope(
                "faculty", current_user.faculty, None, limit + 1, cursor_id, current_uid=uid
            )
        elif scope == "all":
            # "All" = global + faculty + the user's communities, deduped + sorted.
            global_posts = await self.repo.get_posts_by_scope(
                "global", None, None, limit + 1, cursor_id, current_uid=uid
            )
            faculty_posts = await self.repo.get_posts_by_scope(
                "faculty", current_user.faculty, None, limit + 1, cursor_id, current_uid=uid
            )
            community_ids = await self.repo.get_user_community_ids(uid)
            community_posts = (
                await self.repo.get_community_posts(
                    community_ids, limit + 1, cursor_id, current_uid=uid
                )
                if community_ids
                else []
            )
            seen = set()
            merged = []
            for p in global_posts + faculty_posts + community_posts:
                if p["id"] not in seen:
                    seen.add(p["id"])
                    merged.append(p)
            merged.sort(key=lambda p: p["created_at"] or "", reverse=True)
            posts = merged[: limit + 1]
        else:
            posts = await self.repo.get_posts_by_scope(
                scope, None, None, limit + 1, cursor_id, current_uid=uid
            )

        has_more = len(posts) > limit
        items = posts[:limit]
        next_cursor = items[-1]["id"] if has_more and items else None
        return items, next_cursor

    async def get_faculty_feed(
        self,
        current_user: CurrentUser,
        faculty: str,
        limit: int,
        cursor_id: str | None,
    ) -> tuple[list[dict], str | None]:
        posts = await self.repo.get_posts_by_scope(
            "faculty", faculty, None, limit + 1, cursor_id, current_uid=current_user.uid
        )
        has_more = len(posts) > limit
        items = posts[:limit]
        next_cursor = items[-1]["id"] if has_more and items else None
        return items, next_cursor
