"""HTML / text sanitization helpers — defence-in-depth against stored XSS.

User-submitted text is plain text in this app: posts, comments, bios, etc.
We strip any HTML server-side so even if the frontend forgets to escape, the
attack surface is small. For richer content (markdown / WYSIWYG) you would
swap this for `bleach.clean(..., tags=ALLOWED, attributes=ALLOWED)`.
"""

from __future__ import annotations

import html
import re

# Strip <script>, <style>, and any tag pairs entirely (incl. content).
_TAG_BLOCK_RE = re.compile(
    r"<(script|style)\b[^>]*>.*?</\1>",
    re.IGNORECASE | re.DOTALL,
)
# Then strip any remaining tags.
_TAG_ANY_RE = re.compile(r"<[^>]+>")
# Collapse runs of whitespace introduced by stripping.
_WS_RUN_RE = re.compile(r"[ \t]+")


def clean_text(value: str | None, *, max_length: int | None = None) -> str | None:
    """Return value with HTML stripped and whitespace normalized.

    Returns None unchanged so optional fields stay optional.
    """
    if value is None:
        return None
    if not isinstance(value, str):
        value = str(value)
    cleaned = _TAG_BLOCK_RE.sub("", value)
    cleaned = _TAG_ANY_RE.sub("", cleaned)
    # Decode HTML entities so &lt;script&gt; doesn't survive round-trip.
    cleaned = html.unescape(cleaned)
    cleaned = _WS_RUN_RE.sub(" ", cleaned).strip()
    if max_length is not None:
        cleaned = cleaned[:max_length]
    return cleaned
