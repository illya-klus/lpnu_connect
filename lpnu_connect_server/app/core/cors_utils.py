import re

from starlette.requests import Request

from app.settings import settings

_DEV_ORIGIN_RE = re.compile(r"https?://(localhost|127\.0\.0\.1)(:\d+)?")


def cors_headers_for_request(request: Request) -> dict[str, str]:
    """Mirror CORSMiddleware allowlist so error responses still expose CORS headers."""
    origin = request.headers.get("origin")
    if not origin:
        return {}
    if origin in settings.allowed_origins:
        return {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
        }
    if settings.app_env == "development" and _DEV_ORIGIN_RE.fullmatch(origin):
        return {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
        }
    return {}


def apply_cors_headers(response, request: Request):
    for key, value in cors_headers_for_request(request).items():
        response.headers[key] = value
    return response
