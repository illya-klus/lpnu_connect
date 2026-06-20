from app.core.exceptions import NotFoundError
from app.core.security.auth import CurrentUser
from app.modules.users.repository import UserRepository
from app.modules.users.schemas import ProfileUpdate


class UserService:
    def __init__(self, repo: UserRepository):
        self.repo = repo

    async def get_profile(self, uid: str, viewer: CurrentUser | None = None) -> dict:
        user = await self.repo.get(uid)
        if not user:
            raise NotFoundError("User not found")

        # Hide contact details if the user has privacy on
        if not user.get("show_contacts"):
            user.pop("telegram", None)
            user.pop("phone", None)

        return user

    async def update_profile(self, current_user: CurrentUser, data: ProfileUpdate) -> dict:
        payload = data.model_dump(exclude_unset=True, exclude_none=True)
        return await self.repo.update(current_user.uid, payload)

    async def search(
        self,
        faculty: str | None,
        course: int | None,
        group: str | None,
        q: str | None,
        limit: int,
    ) -> list[dict]:
        return await self.repo.search(faculty, course, group, q, limit)
