#!/usr/bin/env python3
"""
Promote a Postgres user to the 'admin' role.

Usage:
    python scripts/create_admin.py <uid>
"""
import asyncio
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))


async def promote_to_admin(uid: str) -> None:
    from sqlalchemy import select

    from app.db import SessionLocal
    from app.models.user import User

    async with SessionLocal() as db:
        res = await db.execute(select(User).where(User.uid == uid))
        user = res.scalar_one_or_none()

        if not user:
            print(f"Error: No user profile found for uid '{uid}'.")
            sys.exit(1)

        if user.role == "admin":
            print(f"User '{uid}' is already an admin.")
            return

        user.role = "admin"
        await db.commit()

        print(f"User '{uid}' ({user.name}) promoted to admin.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("Usage: python scripts/create_admin.py <uid>")
        sys.exit(1)

    asyncio.run(promote_to_admin(sys.argv[1]))
