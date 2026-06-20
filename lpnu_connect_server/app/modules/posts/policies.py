from app.core.security.auth import CurrentUser
from app.shared.types import Role


def can_edit_post(post: dict, current_user: CurrentUser) -> bool:
    """Author can edit own post; admins and moderators can edit any post."""
    if current_user.role in (Role.ADMIN, Role.MODERATOR):
        return True
    return post.get("author_id") == current_user.uid


def can_delete_post(post: dict, current_user: CurrentUser) -> bool:
    """Author can delete own post; admins and moderators can delete any post."""
    if current_user.role in (Role.ADMIN, Role.MODERATOR):
        return True
    return post.get("author_id") == current_user.uid


def can_delete_comment(comment: dict, current_user: CurrentUser) -> bool:
    if current_user.role in (Role.ADMIN, Role.MODERATOR):
        return True
    return comment.get("author_id") == current_user.uid


def can_view_post(post: dict, current_user: CurrentUser) -> bool:
    """Check visibility based on post scope and user's faculty/group."""
    # Адміни і модератори бачать все
    if current_user.role in (Role.ADMIN, Role.MODERATOR):
        return True

    # Схований пост — не видно звичайним користувачам
    if post.get("is_hidden"):
        return False

    scope = post.get("scope")

    # Глобальний пост — видно всім
    if scope == "global":
        return True

    # Пост факультету — тільки якщо факультет співпадає
    if scope == "faculty":
        return post.get("faculty") == current_user.faculty

    # Пост групи — тільки якщо група співпадає
    if scope == "group":
        return post.get("group") == current_user.group

    # Community scope — поки пропускаємо, повернемо True
    if scope == "community":
        return True

    return False
