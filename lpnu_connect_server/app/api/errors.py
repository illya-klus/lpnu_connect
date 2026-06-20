from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.core.cors_utils import apply_cors_headers
from app.core.exceptions import AppError


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def app_error_handler(request: Request, exc: AppError):
        response = JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message},
        )
        return apply_cors_headers(response, request)
