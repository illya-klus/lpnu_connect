"""Integration tests for the posts API."""
from datetime import datetime, timezone
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

NOW = datetime.now(timezone.utc)

SAMPLE_POST = {
    "id": "post1",
    "author_id": "student_uid",
    "text": "Test post",
    "tags": [],
    "scope": "global",
    "like_count": 0,
    "comment_count": 0,
    "is_hidden": False,
    "created_at": NOW,
    "updated_at": NOW,
}


def test_create_post(client: TestClient, mock_db: MagicMock):
    from app.modules.posts import repository as post_repo_module

    original_create = post_repo_module.PostRepository.create

    async def fake_create(self, data):
        return {
            "id": "post1",
            "author_id": data["author_id"],
            "author": {"uid": data["author_id"], "name": "Student", "avatar_url": None},
            "text": data["text"],
            "tags": data.get("tags", []),
            "scope": data.get("scope", "global"),
            "faculty": None,
            "group": None,
            "community_id": None,
            "image_url": None,
            "like_count": 0,
            "comment_count": 0,
            "is_hidden": False,
            "is_liked_by_me": False,
            "created_at": NOW,
            "updated_at": NOW,
        }

    post_repo_module.PostRepository.create = fake_create

    try:
        response = client.post(
            "/api/v1/posts",
            json={"text": "Test post", "scope": "global", "tags": []},
            headers={"Authorization": "Bearer fake_token"},
        )
    finally:
        post_repo_module.PostRepository.create = original_create

    assert response.status_code == 201
    data = response.json()
    assert data["text"] == "Test post"
    assert data["author"]["uid"] == "student_uid"


def test_list_posts_empty(client: TestClient, mock_db: MagicMock):
    from app.modules.posts import repository as post_repo_module

    original_list = post_repo_module.PostRepository.list_posts

    async def fake_list(self, *args, **kwargs):
        return []

    post_repo_module.PostRepository.list_posts = fake_list

    response = client.get(
        "/api/v1/posts",
        headers={"Authorization": "Bearer fake_token"},
    )

    post_repo_module.PostRepository.list_posts = original_list

    assert response.status_code == 200
    assert response.json() == []
