"""Centralized logging configuration with request-ID correlation.

- `setup_logging()` configures the root logger once (text or JSON output).
- `RequestIDMiddleware` attaches a UUID to every request and writes it back
  on the `X-Request-ID` response header.
- `request_id_var` is a ContextVar so handlers downstream can read it without
  threading it through every function.
"""

from __future__ import annotations

import logging
import sys
import time
import uuid
from contextvars import ContextVar
from typing import Any

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from app.settings import settings

# A ContextVar lets log records and exception handlers retrieve the active
# request_id without passing it explicitly.
request_id_var: ContextVar[str] = ContextVar("request_id", default="-")


class RequestIDFilter(logging.Filter):
    """Inject request_id from the ContextVar into every log record."""

    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = request_id_var.get()
        return True


class JSONFormatter(logging.Formatter):
    """Compact JSON formatter — one log per line, easy for CloudWatch / Loki."""

    def format(self, record: logging.LogRecord) -> str:
        import json

        payload: dict[str, Any] = {
            "ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S%z"),
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
            "request_id": getattr(record, "request_id", "-"),
        }
        if record.exc_info:
            payload["exc"] = self.formatException(record.exc_info)
        # Attach any extra fields users passed via logger.info(..., extra={...})
        for key, value in record.__dict__.items():
            if key in payload or key.startswith("_") or key in {
                "args", "asctime", "created", "exc_info", "exc_text", "filename",
                "funcName", "levelname", "levelno", "lineno", "message", "module",
                "msecs", "msg", "name", "pathname", "process", "processName",
                "relativeCreated", "stack_info", "thread", "threadName",
            }:
                continue
            try:
                json.dumps(value)
                payload[key] = value
            except TypeError:
                payload[key] = str(value)
        return json.dumps(payload, ensure_ascii=False)


def setup_logging() -> None:
    """Idempotently configure the root logger from settings."""
    root = logging.getLogger()
    # Avoid stacking duplicate handlers in test reloads / Uvicorn workers.
    if getattr(setup_logging, "_configured", False):
        return

    root.setLevel(settings.log_level.upper())
    handler = logging.StreamHandler(sys.stdout)
    handler.addFilter(RequestIDFilter())

    if settings.log_format == "json":
        handler.setFormatter(JSONFormatter())
    else:
        handler.setFormatter(
            logging.Formatter(
                "%(asctime)s [%(levelname)s] [%(request_id)s] %(name)s: %(message)s",
                datefmt="%Y-%m-%dT%H:%M:%S%z",
            )
        )

    # Replace, don't append — we want a single source of truth.
    for h in list(root.handlers):
        root.removeHandler(h)
    root.addHandler(handler)

    # Quiet down noisy libraries.
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
    logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING)

    setup_logging._configured = True  # type: ignore[attr-defined]


class RequestIDMiddleware(BaseHTTPMiddleware):
    """Tag every request with a UUID and log a one-line summary on completion."""

    LOG = logging.getLogger("http")

    async def dispatch(self, request: Request, call_next) -> Response:
        rid = request.headers.get("x-request-id") or uuid.uuid4().hex
        token = request_id_var.set(rid)
        started = time.perf_counter()
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            response.headers["X-Request-ID"] = rid
            return response
        finally:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            self.LOG.info(
                "request",
                extra={
                    "method": request.method,
                    "path": request.url.path,
                    "status": status,
                    "elapsed_ms": elapsed_ms,
                    "client": getattr(request.client, "host", "-") or "-",
                },
            )
            request_id_var.reset(token)
