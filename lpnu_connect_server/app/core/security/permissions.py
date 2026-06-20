from fastapi import Depends, HTTPException, status

from app.core.security.auth import CurrentUser, get_current_user
from app.shared.types import Role


def is_moderator_or_admin(user: CurrentUser) -> bool:
    return user.role in (Role.MODERATOR, Role.ADMIN)


def require_role(*roles: Role):
    """FastAPI dependency factory — raises 403 if the user's role is not in the list."""

    def dependency(current_user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
        if current_user.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions",
            )
        return current_user

    return dependency


require_admin = require_role(Role.ADMIN)
require_moderator_or_above = require_role(Role.MODERATOR, Role.ADMIN)
