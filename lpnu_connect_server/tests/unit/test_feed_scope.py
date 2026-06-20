"""Unit tests for feed aggregation by scope."""
from unittest.mock import AsyncMock, MagicMock
import pytest
from app.core.security.auth import CurrentUser
from app.modules.feed.repository import FeedRepository
from app.modules.feed.service import FeedService
from app.shared.types import Role

USER = CurrentUser(
    uid="user_uid",
    email="u@lpnu.ua",
    role=Role.STUDENT,
    faculty="ІКТА",
    group="КН-21",
)

GLOBAL_POST = {"id": "p1", "scope": "global", "faculty": None, "created_at": "2026-01-02"}
FACULTY_POST = {"id": "p2", "scope": "faculty", "faculty": "ІКТА", "created_at": "2026-01-01"}
COMMUNITY_POST = {"id": "p3", "scope": "community", "community_id": "c1", "created_at": "2026-01-03"}


def make_service(repo) -> FeedService:
    return FeedService(repo)


@pytest.mark.asyncio
async def test_feed_global_scope():
    repo = MagicMock(spec=FeedRepository)
    repo.get_posts_by_scope = AsyncMock(return_value=[GLOBAL_POST])
    service = make_service(repo)
    items, cursor = await service.get_feed(USER, "global", 20, None)
    assert items == [GLOBAL_POST]
    repo.get_posts_by_scope.assert_awaited_once_with(
        "global", None, None, 21, None, current_uid=USER.uid
    )


@pytest.mark.asyncio
async def test_feed_faculty_scope():
    repo = MagicMock(spec=FeedRepository)
    repo.get_posts_by_scope = AsyncMock(return_value=[FACULTY_POST])
    service = make_service(repo)
    items, cursor = await service.get_feed(USER, "faculty", 20, None)
    assert items == [FACULTY_POST]
    repo.get_posts_by_scope.assert_awaited_once_with(
        "faculty", USER.faculty, None, 21, None, current_uid=USER.uid
    )


@pytest.mark.asyncio
async def test_feed_communities_scope():
    repo = MagicMock(spec=FeedRepository)
    repo.get_user_community_ids = AsyncMock(return_value=["c1"])
    repo.get_community_posts = AsyncMock(return_value=[COMMUNITY_POST])
    service = make_service(repo)
    items, cursor = await service.get_feed(USER, "communities", 20, None)
    assert items == [COMMUNITY_POST]
    repo.get_user_community_ids.assert_awaited_once_with(USER.uid)


@pytest.mark.asyncio
async def test_feed_all_scope_merges_global_and_faculty():
    repo = MagicMock(spec=FeedRepository)
    repo.get_posts_by_scope = AsyncMock(side_effect=[
        [GLOBAL_POST],
        [FACULTY_POST],
    ])
    # The new "all" scope also pulls posts from the user's communities;
    # stub the membership + community-posts lookups so the test still focuses
    # on global+faculty merging.
    repo.get_user_community_ids = AsyncMock(return_value=[])
    repo.get_community_posts = AsyncMock(return_value=[])
    service = make_service(repo)
    items, cursor = await service.get_feed(USER, "all", 20, None)
    ids = [p["id"] for p in items]
    assert "p1" in ids


@pytest.mark.asyncio
async def test_feed_all_scope_deduplicates():
    repo = MagicMock(spec=FeedRepository)
    repo.get_posts_by_scope = AsyncMock(side_effect=[
        [GLOBAL_POST],
        [GLOBAL_POST],  # same post in both
    ])
    repo.get_user_community_ids = AsyncMock(return_value=[])
    repo.get_community_posts = AsyncMock(return_value=[])
    service = make_service(repo)
    items, cursor = await service.get_feed(USER, "all", 20, None)
    assert len(items) == 1


@pytest.mark.asyncio
async def test_feed_pagination_cursor():
    repo = MagicMock(spec=FeedRepository)
    posts = [{"id": f"p{i}", "scope": "global", "faculty": None, "created_at": f"2026-01-{i:02d}"} for i in range(1, 22)]
    repo.get_posts_by_scope = AsyncMock(return_value=posts)
    service = make_service(repo)
    items, cursor = await service.get_feed(USER, "global", 20, None)
    assert len(items) == 20
    assert cursor == items[-1]["id"]