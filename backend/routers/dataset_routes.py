import logging
from pathlib import Path
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.responses import FileResponse, RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from db.session import get_db_session, get_read_db_session
from schemas.dataset_schema import (
    DatasetAssetsResponse,
    DatasetCleaningApplyResponse,
    DatasetCleaningPreviewResponse,
    DatasetCleaningRequest,
    DatasetConfirmRequest,
    DatasetDownloadUrlResponse,
    DatasetEditRequest,
    DatasetEditResponse,
    DatasetPresignRequest,
    DatasetPresignResponse,
    DatasetRowsResponse,
    DatasetSummaryResponse,
    DatasetUploadResponse,
    SampleDatasetInfo,
    UseSampleDatasetRequest,
)
from services.dataset_service import DatasetService, _resolve_dataset_content_type
from services.sample_datasets import list_sample_datasets
from utils.auth import AuthenticatedUser, get_current_user
from utils.rate_limiter import rate_limit_dependency
from utils.storage import (
    create_presigned_download_url_async,
    is_s3_configured,
    is_s3_path,
    resolve_storage_path,
)

router = APIRouter(prefix="/datasets", tags=["datasets"])
logger = logging.getLogger(__name__)
_dataset_rate_limit = rate_limit_dependency("datasets", rate=20, per=60)


@router.post(
    "/presign",
    response_model=DatasetPresignResponse,
    dependencies=[Depends(_dataset_rate_limit)],
)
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


@router.post(
    "/confirm",
    response_model=DatasetUploadResponse,
    status_code=201,
    dependencies=[Depends(_dataset_rate_limit)],
)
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


@router.post(
    "/upload",
    response_model=DatasetUploadResponse,
    status_code=201,
    dependencies=[Depends(_dataset_rate_limit)],
)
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


@router.get("/samples", response_model=list[SampleDatasetInfo])
async def get_sample_datasets(
    request: Request,
    response: Response,
    _current_user: AuthenticatedUser = Depends(get_current_user),
) -> list[SampleDatasetInfo] | Response:
    import hashlib
    import json

    items = [SampleDatasetInfo(**sample.to_dict()) for sample in list_sample_datasets()]
    etag = f'W/"{hashlib.sha256(json.dumps([i.model_dump() for i in items], sort_keys=True).encode()).hexdigest()[:16]}"'
    headers = {
        "Cache-Control": "private, max-age=3600, stale-while-revalidate=86400",
        "ETag": etag,
    }
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers=headers)
    for k, v in headers.items():
        response.headers[k] = v
    return items


@router.post(
    "/use-sample",
    response_model=DatasetUploadResponse,
    status_code=201,
    dependencies=[Depends(_dataset_rate_limit)],
)
async def use_sample_dataset(
    payload: UseSampleDatasetRequest,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> DatasetUploadResponse:
    dataset = await DatasetService(session).use_sample_dataset(
        payload.project_id,
        current_user.user_id,
        payload.sample_id,
    )
    return DatasetUploadResponse.model_validate(dataset)


@router.get("/{project_id}/summary", response_model=DatasetSummaryResponse)
async def get_dataset_summary(
    project_id: UUID,
    session: AsyncSession = Depends(get_read_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> DatasetSummaryResponse:
    payload = await DatasetService(session).get_dataset_summary(
        project_id, current_user.user_id
    )
    return DatasetSummaryResponse(**payload)


@router.get("/shared/{share_token}/eda")
async def get_shared_dataset_eda(
    share_token: str,
    response: Response,
    target_column: str | None = Query(None, max_length=255),
    include_ai: bool = Query(True),
    session: AsyncSession = Depends(get_db_session),
) -> dict:
    response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
    response.headers["Cache-Control"] = "public, max-age=10, s-maxage=15, must-revalidate"
    return await DatasetService(session).get_shared_dataset_eda(
        share_token=share_token,
        target_column=target_column,
        include_ai=include_ai,
    )


@router.get("/{project_id}/eda")
async def get_dataset_eda(
    project_id: UUID,
    target_column: str | None = Query(None, max_length=255),
    include_ai: bool = Query(True),
    session: AsyncSession = Depends(get_read_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict:
    return await DatasetService(session).get_dataset_eda(
        project_id=project_id,
        user_id=current_user.user_id,
        target_column=target_column,
        include_ai=include_ai,
    )


@router.get("/{project_id}/rows", response_model=DatasetRowsResponse)
async def get_dataset_rows(
    project_id: UUID,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=10, le=50),
    missing_only: bool = Query(False),
    missing_column: str | None = Query(None, max_length=255),
    search: str | None = Query(None, max_length=200),
    search_mode: Literal["contains", "exact", "regex"] = Query("contains"),
    filters: str | None = Query(None, max_length=4000),
    sort_by: str | None = Query(None, max_length=255),
    sort_dir: Literal["asc", "desc"] = Query("asc"),
    session: AsyncSession = Depends(get_read_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> DatasetRowsResponse:
    import json

    parsed_filters: list[dict] | None = None
    if filters and filters.strip():
        try:
            raw_filters = json.loads(filters)
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=400, detail="Invalid JSON in filters parameter") from exc
        if not isinstance(raw_filters, list):
            raise HTTPException(status_code=400, detail="filters parameter must be a JSON array")
        if len(raw_filters) > 30:
            raise HTTPException(status_code=400, detail="Too many column filters (max 30)")
        parsed_filters = raw_filters

    payload = await DatasetService(session).get_dataset_rows(
        project_id=project_id,
        user_id=current_user.user_id,
        page=page,
        page_size=page_size,
        missing_only=missing_only,
        missing_column=missing_column,
        search=search,
        search_mode=search_mode,
        column_filters=parsed_filters,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )
    return DatasetRowsResponse(**payload)


@router.patch(
    "/{project_id}/cells",
    response_model=DatasetEditResponse,
    dependencies=[Depends(_dataset_rate_limit)],
)
async def edit_dataset_cells(
    project_id: UUID,
    payload: DatasetEditRequest,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> DatasetEditResponse:
    result = await DatasetService(session).edit_dataset(
        project_id=project_id,
        user_id=current_user.user_id,
        edits=[e.model_dump() for e in payload.edits],
        delete_rows=payload.delete_rows,
        add_rows=[r.model_dump() for r in payload.add_rows],
    )
    return DatasetEditResponse(**result)


@router.get("/{project_id}/cleaning/audit")
async def audit_dataset_cleaning(
    project_id: UUID,
    session: AsyncSession = Depends(get_read_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> dict:
    return await DatasetService(session).audit_dataset_cleaning(
        project_id=project_id,
        user_id=current_user.user_id,
    )


@router.post(
    "/{project_id}/cleaning/preview",
    response_model=DatasetCleaningPreviewResponse,
    dependencies=[Depends(_dataset_rate_limit)],
)
async def preview_dataset_cleaning(
    project_id: UUID,
    payload: DatasetCleaningRequest,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> DatasetCleaningPreviewResponse:
    result = await DatasetService(session).preview_dataset_cleaning(
        project_id=project_id,
        user_id=current_user.user_id,
        op=payload.op,
        column=payload.column,
        params=payload.params,
    )
    return DatasetCleaningPreviewResponse(**result)


@router.post(
    "/{project_id}/cleaning/apply",
    response_model=DatasetCleaningApplyResponse,
    dependencies=[Depends(_dataset_rate_limit)],
)
async def apply_dataset_cleaning(
    project_id: UUID,
    payload: DatasetCleaningRequest,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> DatasetCleaningApplyResponse:
    result = await DatasetService(session).apply_dataset_cleaning(
        project_id=project_id,
        user_id=current_user.user_id,
        op=payload.op,
        column=payload.column,
        params=payload.params,
    )
    return DatasetCleaningApplyResponse(**result)


@router.post(
    "/{project_id}/revert",
    response_model=DatasetEditResponse,
    dependencies=[Depends(_dataset_rate_limit)],
)
async def revert_dataset(
    project_id: UUID,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> DatasetEditResponse:
    result = await DatasetService(session).revert_dataset_to_original(
        project_id=project_id,
        user_id=current_user.user_id,
    )
    return DatasetEditResponse(**result)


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
        url = await create_presigned_download_url_async(
            dataset.file_path,
            filename=safe_name,
            content_type=_resolve_dataset_content_type(safe_name),
        )
        return RedirectResponse(url=url, status_code=307)

    resolved_path = resolve_storage_path(dataset.file_path, allowed_user_id=current_user.user_id)
    if not Path(resolved_path).exists():
        raise HTTPException(status_code=404, detail="Dataset file not found")

    return FileResponse(
        path=resolved_path,
        filename=safe_name,
        media_type="application/octet-stream",
    )


@router.get("/{project_id}/assets", response_model=DatasetAssetsResponse)
async def get_dataset_assets(
    project_id: UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=24, ge=1, le=100),
    label: str | None = Query(default=None, max_length=120),
    flag: str | None = Query(default=None, max_length=64),
    search: str | None = Query(default=None, max_length=200),
    prefix: str | None = Query(default=None, max_length=512),
    session: AsyncSession = Depends(get_read_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> DatasetAssetsResponse:
    result = await DatasetService(session).get_dataset_assets(
        project_id=project_id,
        user_id=current_user.user_id,
        page=page,
        page_size=page_size,
        label=label,
        flag=flag,
        search=search,
        prefix=prefix,
    )
    return DatasetAssetsResponse(**result)


@router.get("/{project_id}/media-preview")
async def get_dataset_media_preview(
    project_id: UUID,
    request: Request,
    path: str | None = Query(default=None, max_length=512),
    session: AsyncSession = Depends(get_read_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> Response:
    import hashlib

    content, content_type = await DatasetService(session).get_media_preview(
        project_id=project_id,
        user_id=current_user.user_id,
        member_path=path,
    )
    etag = f'W/"{hashlib.sha256(content).hexdigest()[:16]}"'
    headers = {
        "Cache-Control": "private, max-age=3600",
        "ETag": etag,
        "X-Content-Type-Options": "nosniff",
    }
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers=headers)
    return Response(
        content=content,
        media_type=content_type,
        headers=headers,
    )
