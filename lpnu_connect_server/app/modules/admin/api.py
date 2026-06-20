import asyncio
import os
import sys
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.schemas.common import MessageResponse
from app.core.audits import log_admin_action
from app.core.security.auth import CurrentUser
from app.core.security.permissions import require_admin, require_moderator_or_above
from app.db import get_db
from app.settings import settings
from app.modules.admin.repository import AdminRepository
from app.modules.admin.schemas import BanUserRequest, UpdateReportStatus, PaginatedResponse
from app.modules.admin.service import AdminService
from app.modules.reports.schemas import ReportResponse

router = APIRouter()


def _get_service(db=Depends(get_db)) -> AdminService:
    return AdminService(AdminRepository(db))


@router.get("/reports", response_model=PaginatedResponse[ReportResponse])
async def list_reports(
    status: str | None = Query(None, description="pending/resolved/dismissed"),
    page: int = Query(1, ge=1, description="Номер сторінки"),
    limit: int = Query(20, ge=1, le=100, description="Кількість на сторінці"),
    current_user: CurrentUser = Depends(require_moderator_or_above),
    service: AdminService = Depends(_get_service),
):
    return await service.list_reports(status, page, limit)


@router.patch("/reports/{report_id}", response_model=ReportResponse)
async def update_report(
    report_id: str,
    body: UpdateReportStatus,
    current_user: CurrentUser = Depends(require_moderator_or_above),
    service: AdminService = Depends(_get_service),
):
    return await service.update_report(report_id, body, current_user)


@router.post("/posts/{post_id}/hide", response_model=MessageResponse)
async def hide_post(
    post_id: str,
    current_user: CurrentUser = Depends(require_moderator_or_above),
    service: AdminService = Depends(_get_service),
):
    await service.hide_post(post_id)
    log_admin_action(current_user, "hide_post", target=post_id)
    return {"message": "Post hidden"}


@router.post("/posts/{post_id}/show", response_model=MessageResponse)
async def show_post(
    post_id: str,
    current_user: CurrentUser = Depends(require_moderator_or_above),
    service: AdminService = Depends(_get_service),
):
    await service.show_post(post_id)
    log_admin_action(current_user, "show_post", target=post_id)
    return {"message": "Post visible"}


@router.post("/posts/{post_id}/comments/{comment_id}/hide", response_model=MessageResponse)
async def hide_comment(
    post_id: str,
    comment_id: str,
    current_user: CurrentUser = Depends(require_moderator_or_above),
    service: AdminService = Depends(_get_service),
):
    await service.hide_comment(post_id, comment_id)
    log_admin_action(current_user, "hide_comment", target=comment_id)
    return {"message": "Comment hidden"}


@router.post("/users/{uid}/ban", response_model=MessageResponse)
async def ban_user(
    uid: str,
    body: BanUserRequest,
    current_user: CurrentUser = Depends(require_admin),
    service: AdminService = Depends(_get_service),
):
    await service.ban_user(uid)
    log_admin_action(current_user, "ban_user", target=uid)
    return {"message": "User banned"}


@router.post("/users/{uid}/unban", response_model=MessageResponse)
async def unban_user(
    uid: str,
    current_user: CurrentUser = Depends(require_admin),
    service: AdminService = Depends(_get_service),
):
    await service.unban_user(uid)
    log_admin_action(current_user, "unban_user", target=uid)
    return {"message": "User unbanned"}


@router.post("/run-full-seed", response_model=dict)
async def run_full_seed(
    wipe: bool = Query(False, description="TRUNCATE app tables before seeding (destructive)"),
    current_user: CurrentUser = Depends(require_admin),
):
    """[development] Run scripts/seed_pg.py with bundled defaults. Requires admin."""
    if settings.app_env != "development":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")
    root = Path(__file__).resolve().parents[3]
    script = root / "scripts" / "seed_pg.py"
    if not script.is_file():
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="scripts/seed_pg.py not found",
        )
    args = [
        sys.executable, str(script),
        "--users", "80", "--communities", "24", "--posts", "150",
        "--comments-max", "5", "--likes-max", "15",
        "--lab-requests", "40", "--calendar", "30",
    ]
    if wipe:
        args.append("--wipe")
    proc = await asyncio.create_subprocess_exec(
        *args, cwd=str(root), env=os.environ.copy(),
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
    )
    try:
        out, err = await asyncio.wait_for(proc.communicate(), timeout=300)
    except asyncio.TimeoutError:
        proc.kill()
        raise HTTPException(status_code=504, detail="Seed subprocess timed out") from None
    if proc.returncode != 0:
        raise HTTPException(status_code=500, detail=err.decode("utf-8", errors="replace")[:4000])
    return {"message": "Seed completed", "stdout_tail": out.decode("utf-8", errors="replace")[-2000:]}