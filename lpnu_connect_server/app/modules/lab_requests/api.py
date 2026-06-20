from fastapi import APIRouter, Depends, Query, status

from app.api.schemas.common import MessageResponse
from app.core.security.auth import CurrentUser, get_current_user
from app.db import get_db
from app.modules.lab_requests.repository import LabRequestRepository
from app.modules.lab_requests.schemas import (
    LabRequestCreate,
    LabRequestResponse,
    LabRequestUpdate,
)
from app.modules.lab_requests.service import LabRequestService

router = APIRouter()


def _get_service(db=Depends(get_db)) -> LabRequestService:
    return LabRequestService(LabRequestRepository(db))


@router.get("", response_model=list[LabRequestResponse])
async def list_lab_requests(
    subject: str | None = Query(None),
    q: str | None = Query(None, description="Search title/body"),
    status: str | None = Query(None, description="open | closed"),
    limit: int = Query(20, ge=1, le=100),
    cursor: str | None = Query(None),
    current_user: CurrentUser = Depends(get_current_user),
    service: LabRequestService = Depends(_get_service),
):
    return await service.list_requests(subject, q, status, limit, cursor)


@router.post("", response_model=LabRequestResponse, status_code=status.HTTP_201_CREATED)
async def create_lab_request(
    body: LabRequestCreate,
    current_user: CurrentUser = Depends(get_current_user),
    service: LabRequestService = Depends(_get_service),
):
    return await service.create(current_user, body)


@router.get("/{request_id}", response_model=LabRequestResponse)
async def get_lab_request(
    request_id: str,
    current_user: CurrentUser = Depends(get_current_user),
    service: LabRequestService = Depends(_get_service),
):
    return await service.get(request_id)


@router.patch("/{request_id}", response_model=LabRequestResponse)
async def update_lab_request(
    request_id: str,
    body: LabRequestUpdate,
    current_user: CurrentUser = Depends(get_current_user),
    service: LabRequestService = Depends(_get_service),
):
    return await service.update(request_id, current_user, body)


@router.delete("/{request_id}", response_model=MessageResponse)
async def delete_lab_request(
    request_id: str,
    current_user: CurrentUser = Depends(get_current_user),
    service: LabRequestService = Depends(_get_service),
):
    await service.delete(request_id, current_user)
    return {"message": "Lab request deleted"}
