import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from app.api.errors import register_error_handlers
from app.api.router import api_router
from app.core.cors_utils import apply_cors_headers
from app.core.logging import RequestIDMiddleware, setup_logging
from app.modules.health.api import router as health_router
from app.settings import settings

# Initialize logging before the app instance — covers import-time errors too.
setup_logging()

log = logging.getLogger(__name__)

limiter = Limiter(key_func=get_remote_address)

app = FastAPI(
    title="LPNU Connect API",
    description="Backend API for the LPNU Connect student network (Lviv Polytechnic)",
    version="0.1.0",
    docs_url="/docs" if not settings.is_production or settings.debug else None,
    redoc_url="/redoc" if not settings.is_production or settings.debug else None,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# CORS — explicit origins in production, friendly localhost regex in dev.
if settings.is_production:
    _cors_kw: dict = {
        "allow_origins": settings.allowed_origins,
        "allow_credentials": True,
        "allow_methods": ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        "allow_headers": ["Authorization", "Content-Type", "Accept", "X-Request-ID"],
        "expose_headers": ["X-Request-ID"],
    }
else:
    _cors_kw = {
        "allow_origins": settings.allowed_origins,
        "allow_credentials": True,
        "allow_methods": ["*"],
        "allow_headers": ["*"],
        "expose_headers": ["X-Request-ID"],
        "allow_origin_regex": r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    }

app.add_middleware(CORSMiddleware, **_cors_kw)
app.add_middleware(RequestIDMiddleware)

# Health probes — register before /api/v1 so they're easy to find.
app.include_router(health_router, prefix="/health", tags=["health"])
app.include_router(api_router, prefix="/api/v1")
register_error_handlers(app)


@app.exception_handler(Exception)
async def unhandled_exception_with_cors(request: Request, exc: Exception):
    """Catch-all so CORS headers reach the browser on unexpected 500s.

    The real error is always logged. The response body only includes details
    when DEBUG=true.
    """
    log.exception("unhandled exception", extra={"path": request.url.path})
    response = JSONResponse(
        status_code=500,
        content={
            "detail": str(exc) if settings.debug else "Internal server error",
        },
    )
    return apply_cors_headers(response, request)
