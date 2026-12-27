import logging
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from db.session import get_db_session
from schemas.dataset_schema import (
    DatasetConfirmRequest,
    DatasetDownloadUrlResponse,
    DatasetPresignRequest,
    DatasetPresignResponse,
    DatasetUploadResponse,
)
from services.dataset_service import DatasetService
from utils.auth import AuthenticatedUser, get_current_user
from utils.storage import is_s3_configured, is_s3_path, resolve_storage_path, stream_s3_object

router = APIRouter(prefix="/datasets", tags=["datasets"])
logger = logging.getLogger(__name__)


@router.post("/presign", response_model=DatasetPresignResponse)
async def presign_dataset_upload(
    payload: DatasetPresignRequest,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> DatasetPresignResponse:
    return await DatasetService(session).presign_upload(
        payload.project_id,
        current_user.user_id,
        payload.file_name,
        payload.file_size,
        payload.content_type,
    )


@router.post("/confirm", response_model=DatasetUploadResponse, status_code=201)
async def confirm_dataset_upload(
    payload: DatasetConfirmRequest,
    background_tasks: BackgroundTasks = None,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> DatasetUploadResponse:
    dataset = await DatasetService(session).confirm_direct_upload(
        payload.project_id,
        current_user.user_id,
        payload.storage_key,
        payload.file_name,
        payload.file_size,
        background_tasks,
    )
    return DatasetUploadResponse.model_validate(dataset)


@router.post("/upload", response_model=DatasetUploadResponse, status_code=201)
async def upload_dataset(
    project_id: UUID = Form(...),
    file: UploadFile = File(...),
    background_tasks: BackgroundTasks = None,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> DatasetUploadResponse:
    logger.info(
        f"Upload request received: project_id={project_id}, filename={file.filename}, content_type={file.content_type}"
    )

    if not file.filename:
        logger.warning("Upload request with empty filename")
        raise HTTPException(status_code=400, detail="Filename is required")

    dataset = await DatasetService(session).upload_dataset(
        project_id, current_user.user_id, file, background_tasks
    )
    return DatasetUploadResponse.model_validate(dataset)


@router.get("/{project_id}/download-url", response_model=DatasetDownloadUrlResponse)
async def get_dataset_download_url(
    project_id: UUID,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> DatasetDownloadUrlResponse:
    url, file_name = await DatasetService(session).get_dataset_download_url(
        project_id, current_user.user_id
    )
    return DatasetDownloadUrlResponse(download_url=url, file_name=file_name)


@router.get("/{project_id}/download")
async def download_dataset(
    project_id: UUID,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    dataset = await DatasetService(session).get_latest_dataset_for_download(
        project_id, current_user.user_id
    )
    safe_name = Path(dataset.file_name).name.replace('"', "")

    if is_s3_path(dataset.file_path) and is_s3_configured():
        return StreamingResponse(
            stream_s3_object(dataset.file_path),
            media_type="application/octet-stream",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}"'},
        )

    resolved_path = resolve_storage_path(dataset.file_path, allowed_user_id=current_user.user_id)
    if not Path(resolved_path).exists():
        raise HTTPException(status_code=404, detail="Dataset file not found")

    return FileResponse(
        path=resolved_path,
        filename=safe_name,
        media_type="application/octet-stream",
    )
