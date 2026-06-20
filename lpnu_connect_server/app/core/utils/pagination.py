from dataclasses import dataclass, field
from typing import Generic, TypeVar

T = TypeVar("T")

DEFAULT_LIMIT = 20
MAX_LIMIT = 100


@dataclass
class Page(Generic[T]):
    items: list[T]
    next_cursor: str | None = None
    total: int | None = None


def clamp_limit(limit: int) -> int:
    return max(1, min(limit, MAX_LIMIT))


def paginate_query(query, limit: int, cursor_doc=None):
    """Apply cursor-based pagination to a Firestore query."""
    if cursor_doc is not None:
        query = query.start_after(cursor_doc)
    return query.limit(limit + 1)  # fetch one extra to detect next page


def build_page(docs: list, limit: int, id_field: str = "id") -> tuple[list, str | None]:
    """Given a list of docs (fetched with limit+1), return (items, next_cursor)."""
    has_more = len(docs) > limit
    items = docs[:limit]
    next_cursor = items[-1][id_field] if has_more and items else None
    return items, next_cursor
