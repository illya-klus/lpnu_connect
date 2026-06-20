"""Insert minimal demo rows when the database has no users (development only)."""

from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security.auth import hash_password
from app.models.community import Community, CommunityMember
from app.models.post import Post
from app.models.user import User


async def count_users(db: AsyncSession) -> int:
    return int(await db.scalar(select(func.count()).select_from(User)) or 0)


async def bootstrap_empty_database(db: AsyncSession) -> dict:
    """Create base admin + student users, one community, one post."""
    if await count_users(db) > 0:
        return {"inserted": False, "message": "Users already exist; skipped."}

    now = datetime.now(timezone.utc)
    default_password_hash = hash_password("password123")

    users = [
        User(
            uid="seed_user_1",
            email="ivan@lpnu.ua",
            password_hash=default_password_hash,
            name="Іван Петренко",
            faculty="ІКТА",
            dept="Кафедра КН",
            course=2,
            group="КН-21",
            bio="Люблю Python і каву",
            interests=["python", "ai"],
            avatar_url=None,
            role="student",
            is_banned=False,
            show_contacts=True,
            telegram="@ivan_lpnu",
            phone=None,
            created_at=now,
            updated_at=now,
        ),
        User(
            uid="seed_user_2",
            email="oksana@lpnu.ua",
            password_hash=default_password_hash,
            name="Оксана Коваль",
            faculty="ІКТА",
            dept="Кафедра КН",
            course=3,
            group="КН-31",
            bio="Frontend dev in progress",
            interests=["react", "design"],
            avatar_url=None,
            role="student",
            is_banned=False,
            show_contacts=False,
            telegram=None,
            phone=None,
            created_at=now,
            updated_at=now,
        ),
        User(
            uid="seed_admin_1",
            email="admin@lpnu.ua",
            password_hash=default_password_hash,
            name="Адміністратор",
            faculty="ІКТА",
            dept=None,
            course=1,
            group="ADMIN",
            bio="System admin",
            interests=[],
            avatar_url=None,
            role="admin",
            is_banned=False,
            show_contacts=False,
            telegram=None,
            phone=None,
            created_at=now,
            updated_at=now,
        ),
    ]
    for u in users:
        db.add(u)

    cid = str(uuid4())
    community = Community(
        id=cid,
        name="LPNU Connect · Welcome",
        description="Default community after bootstrap.",
        type="custom",
        owner_id="seed_admin_1",
        member_count=1,
        created_at=now,
    )
    db.add(community)
    db.add(
        CommunityMember(
            id=str(uuid4()),
            community_id=cid,
            user_id="seed_admin_1",
            role="owner",
            joined_at=now,
        )
    )

    pid = str(uuid4())
    db.add(
        Post(
            id=pid,
            author_id="seed_admin_1",
            text="Welcome to LPNU Connect. This post was created by the dev bootstrap.",
            tags=["welcome", "bootstrap"],
            scope="global",
            faculty=None,
            group=None,
            community_id=None,
            image_url=None,
            like_count=0,
            comment_count=0,
            is_hidden=False,
            created_at=now,
            updated_at=now,
        )
    )

    await db.commit()
    return {"inserted": True, "message": "Bootstrap users + welcome post created."}
