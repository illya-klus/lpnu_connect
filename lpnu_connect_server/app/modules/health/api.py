"""Health endpoints.

Use `/health/live` for orchestrator liveness probes (process is up).
Use `/health/ready` for readiness probes (DB reachable, deps healthy).
Both are unauthenticated — they should be cheap, side-effect free, and not log noise.
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db

router = APIRouter()
log = logging.getLogger(__name__)


@router.get("/live", summary="Liveness probe — process is responsive")
async def liveness() -> dict:
    return {"status": "ok"}


@router.get("/ready", summary="Readiness probe — DB reachable")
async def readiness(response: Response, db: AsyncSession = Depends(get_db)) -> dict:
    try:
        await db.execute(text("SELECT 1"))
        return {"status": "ok", "db": "ok"}
    except Exception as exc:  # pragma: no cover — only hit when DB is dead
        log.exception("readiness check failed")
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return {"status": "degraded", "db": "down", "error": str(exc)}
