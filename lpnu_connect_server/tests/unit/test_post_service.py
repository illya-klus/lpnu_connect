"""Unit tests for PostService."""
from unittest.mock import MagicMock

import pytest

from app.core.exceptions import ForbiddenError, NotFoundError
from app.core.security.auth import CurrentUser
from app.modules.posts.repository import PostRepository
from app.modules.posts.schemas import CommentCreate, PostCreate
from app.modules.posts.service import PostService
from app.shared.types import PostScope, Role

STUDENT = CurrentUser(uid="uid1", email="s@lpnu.ua", role=Role.STUDENT)
ADMIN = CurrentUser(uid="admin", email="a@lpnu.ua", role=Role.ADMIN)
OTHER = CurrentUser(uid="uid2", email="o@lpnu.ua", role=Role.STUDENT)

SAMPLE_POST = {
    "id": "post1",
    "author_id": "uid1",
    "author": {"uid": "uid1", "name": "Ivan", "avatar_url": None},
    "text": "Hello LPNU",
    "tags": [],
    "scope": "global",
    "like_count": 0,
    "comment_count": 0,
    "is_hidden": False,
}


def make_service(repo: MagicMock) -> PostService:
    return PostService(repo)


# ── create_post ────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_create_post_sets_author_id():
    repo = MagicMock(spec=PostRepository)
    repo.create.return_value = {**SAMPLE_POST}
    service = make_service(repo)

    data = PostCreate(text="Hello LPNU", scope=PostScope.GLOBAL)
    result = await service.create_post(STUDENT, data)

    call_args = repo.create.await_args.args[0]
    assert call_args["author_id"] == STUDENT.uid
    assert result["id"] == "post1"


# ── get_post ───────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_get_post_not_found_raises():
    repo = MagicMock(spec=PostRepository)
    repo.get.return_value = None
    service = make_service(repo)

    with pytest.raises(NotFoundError):
        await service.get_post("missing", STUDENT)


@pytest.mark.asyncio
async def test_get_hidden_post_raises_for_student():
    repo = MagicMock(spec=PostRepository)
    repo.get.return_value = {**SAMPLE_POST, "is_hidden": True}
    service = make_service(repo)

    with pytest.raises(NotFoundError):
        await service.get_post("post1", STUDENT)


@pytest.mark.asyncio
async def test_get_hidden_post_visible_for_admin():
    repo = MagicMock(spec=PostRepository)
    hidden = {**SAMPLE_POST, "is_hidden": True}
    repo.get.return_value = hidden
    service = make_service(repo)

    result = await service.get_post("post1", ADMIN)
    assert result["is_hidden"] is True


# ── delete_post ────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_delete_own_post():
    repo = MagicMock(spec=PostRepository)
    repo.get.return_value = SAMPLE_POST
    service = make_service(repo)

    await service.delete_post("post1", STUDENT)
    repo.delete.assert_awaited_once_with("post1")


@pytest.mark.asyncio
async def test_delete_other_post_raises():
    repo = MagicMock(spec=PostRepository)
    repo.get.return_value = SAMPLE_POST  # author_id = uid1
    service = make_service(repo)

    with pytest.raises(ForbiddenError):
        await service.delete_post("post1", OTHER)


@pytest.mark.asyncio
async def test_admin_can_delete_any_post():
    repo = MagicMock(spec=PostRepository)
    repo.get.return_value = SAMPLE_POST
    service = make_service(repo)

    await service.delete_post("post1", ADMIN)
    repo.delete.assert_awaited_once_with("post1")


# ── toggle_like ────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_like_post():
    repo = MagicMock(spec=PostRepository)
    repo.get.return_value = SAMPLE_POST
    repo.is_liked.return_value = False
    repo.add_like.return_value = 1
    service = make_service(repo)

    result = await service.toggle_like("post1", STUDENT)
    assert result["liked"] is True
    assert result["like_count"] == 1


@pytest.mark.asyncio
async def test_unlike_post():
    repo = MagicMock(spec=PostRepository)
    repo.get.return_value = SAMPLE_POST
    repo.is_liked.return_value = True
    repo.remove_like.return_value = 0
    service = make_service(repo)

    result = await service.toggle_like("post1", STUDENT)
    assert result["liked"] is False
    assert result["like_count"] == 0


# ── comments ───────────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_add_comment():
    repo = MagicMock(spec=PostRepository)
    repo.get.return_value = SAMPLE_POST
    repo.add_comment.return_value = {
        "id": "c1",
        "post_id": "post1",
        "author_id": "uid1",
        "text": "nice post",
        "is_hidden": False,
    }
    service = make_service(repo)

    data = CommentCreate(text="nice post")
    result = await service.add_comment("post1", STUDENT, data)
    assert result["id"] == "c1"


@pytest.mark.asyncio
async def test_delete_comment_not_owner_raises():
    repo = MagicMock(spec=PostRepository)
    repo.get_comment.return_value = {
        "id": "c1",
        "post_id": "post1",
        "author_id": "uid1",
        "text": "hi",
    }
    service = make_service(repo)

    with pytest.raises(ForbiddenError):
        await service.delete_comment("post1", "c1", OTHER)
