import json
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import FileResponse, RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from db.session import get_db_session
from models.notebook import Notebook
from schemas.notebook_schema import (
    ExecutionStatusResponse,
    NotebookDetailResponse,
    NotebookDownloadUrlResponse,
    NotebookExecuteCellRequest,
    NotebookExecuteCellResponse,
    NotebookGenerateRequest,
    NotebookHealRequest,
    NotebookHealResponse,
    NotebookResponse,
    NotebookShareResponse,
    PublicGalleryItemResponse,
    SharedNotebookResponse,
)
from services.execution_service import (
    SandboxUnavailableError,
    SandboxValidationError,
    execute_cell_async,
    get_execution_status,
)
from services.notebook_service import (
    NotebookService,
    _sanitize_unsplit_notebook_content,
    notebook_to_python_script,
)
from utils.auth import AuthenticatedUser, get_current_user
from utils.rate_limiter import rate_limit_dependency
from utils.storage import (
    create_presigned_download_url_async,
    is_s3_configured,
    is_s3_path,
    resolve_storage_path,
)

router = APIRouter(prefix="/notebook", tags=["notebook"])
_notebook_generate_rate_limit = rate_limit_dependency("notebook_generate", rate=10, per=60)
_notebook_heal_rate_limit = rate_limit_dependency("notebook_heal", rate=20, per=60)
_notebook_exec_rate_limit = rate_limit_dependency("notebook_exec", rate=10, per=60)


async def _build_notebook_download_response(notebook: Notebook, user_id: str) -> Response:
    filename = (Path(notebook.notebook_path).name or f"notebook_v{notebook.version}.ipynb").replace('"', "")

    if is_s3_path(notebook.notebook_path) and is_s3_configured():
        url = await create_presigned_download_url_async(
            notebook.notebook_path,
            filename=filename,
            content_type="application/x-ipynb+json",
        )
        return RedirectResponse(url=url, status_code=307)

    if notebook.content is not None:
        sanitized = _sanitize_unsplit_notebook_content(dict(notebook.content))
        return Response(
            content=json.dumps(sanitized, indent=2),
            media_type="application/x-ipynb+json",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    # Legacy fallback for notebooks stored on disk before PostgreSQL/S3 storage.
    resolved_path = resolve_storage_path(notebook.notebook_path, allowed_user_id=user_id)
    path_obj = Path(resolved_path)
    if not path_obj.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notebook file not found")

    return FileResponse(
        path=resolved_path,
        filename=filename,
        media_type="application/x-ipynb+json",
    )


@router.post(
    "/generate",
    response_model=NotebookResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(_notebook_generate_rate_limit)],
)
async def generate_notebook(
    payload: NotebookGenerateRequest,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> NotebookResponse:
    notebook = await NotebookService(session).generate_notebook(
        payload.project_id,
        current_user.user_id,
        target_column=payload.target_column,
        problem_type=payload.problem_type,
        instructions=payload.instructions,
    )
    return NotebookResponse.model_validate(notebook)


@router.get("/project/{project_id}", response_model=list[NotebookResponse])
async def list_project_notebooks(
    project_id: UUID,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> list[NotebookResponse]:
    notebooks = await NotebookService(session).list_notebooks_for_project(project_id, current_user.user_id)
    return [NotebookResponse.model_validate(nb) for nb in notebooks]


@router.get("/download-url", response_model=NotebookDownloadUrlResponse)
async def get_notebook_download_url(
    notebook_path: str,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> NotebookDownloadUrlResponse:
    url, filename = await NotebookService(session).get_notebook_download_url(
        notebook_path, current_user.user_id
    )
    return NotebookDownloadUrlResponse(download_url=url, filename=filename)


@router.get("/download")
async def download_notebook(
    notebook_path: str,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> Response:
    notebook = await NotebookService(session).get_notebook_for_download(notebook_path, current_user.user_id)
    return await _build_notebook_download_response(notebook, current_user.user_id)


@router.get("/gallery", response_model=list[PublicGalleryItemResponse])
async def list_gallery_notebooks(
    response: Response,
    limit: int = 24,
    session: AsyncSession = Depends(get_db_session),
) -> list[PublicGalleryItemResponse]:
    response.headers["Cache-Control"] = "public, max-age=60, s-maxage=60, stale-while-revalidate=600"
    items = await NotebookService(session).list_public_notebooks(limit=limit)
    return [PublicGalleryItemResponse(**item) for item in items]


@router.get("/shared/{share_token}", response_model=SharedNotebookResponse)
async def get_shared_notebook(
    share_token: str,
    response: Response,
    session: AsyncSession = Depends(get_db_session),
) -> SharedNotebookResponse:
    response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
    response.headers["Cache-Control"] = "public, max-age=60, s-maxage=60, stale-while-revalidate=600"
    data = await NotebookService(session).get_shared_notebook(share_token)
    return SharedNotebookResponse(**data)


@router.get("/{notebook_id}", response_model=NotebookDetailResponse)
async def get_notebook_detail(
    notebook_id: UUID,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> NotebookDetailResponse:
    notebook, content = await NotebookService(session).get_notebook_detail(notebook_id, current_user.user_id)
    return NotebookDetailResponse(
        notebook_id=notebook.notebook_id,
        project_id=notebook.project_id,
        notebook_path=notebook.notebook_path,
        version=notebook.version,
        notebook_metadata=notebook.notebook_metadata,
        share_token=notebook.share_token,
        is_public=notebook.is_public,
        created_at=notebook.created_at,
        content=content,
    )


@router.get("/{notebook_id}/download")
async def download_notebook_by_id(
    notebook_id: UUID,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> Response:
    notebook = await NotebookService(session).get_notebook_by_id_for_download(notebook_id, current_user.user_id)
    return await _build_notebook_download_response(notebook, current_user.user_id)


@router.get("/{notebook_id}/export-py")
async def export_notebook_python(
    notebook_id: UUID,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> Response:
    notebook, content = await NotebookService(session).get_notebook_detail(notebook_id, current_user.user_id)
    base_name = (Path(notebook.notebook_path).stem or f"notebook_v{notebook.version}").replace('"', "")
    filename = f"{base_name}.py"
    script = notebook_to_python_script(content, title=base_name)
    return Response(
        content=script,
        media_type="text/x-python; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/{notebook_id}/share", response_model=NotebookShareResponse)
async def share_notebook(
    notebook_id: UUID,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> NotebookShareResponse:
    notebook = await NotebookService(session).create_share_link(notebook_id, current_user.user_id)
    return NotebookShareResponse(
        notebook_id=notebook.notebook_id,
        share_token=notebook.share_token or "",
        is_public=notebook.is_public,
    )


@router.delete("/{notebook_id}/share", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_notebook_share(
    notebook_id: UUID,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> Response:
    await NotebookService(session).revoke_share_link(notebook_id, current_user.user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/execution/status", response_model=ExecutionStatusResponse)
async def notebook_execution_status(
    _current_user: AuthenticatedUser = Depends(get_current_user),
) -> ExecutionStatusResponse:
    return ExecutionStatusResponse(**get_execution_status())


@router.post(
    "/{notebook_id}/execute-cell",
    response_model=NotebookExecuteCellResponse,
    dependencies=[Depends(_notebook_exec_rate_limit)],
)
async def execute_notebook_cell(
    notebook_id: UUID,
    payload: NotebookExecuteCellRequest,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> NotebookExecuteCellResponse:
    # Verify notebook ownership before attempting execution.
    await NotebookService(session).get_notebook_by_id_for_download(
        notebook_id, current_user.user_id
    )
    try:
        output = await execute_cell_async(payload.source)
    except SandboxUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail=str(exc),
        ) from exc
    except SandboxValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    return NotebookExecuteCellResponse(
        cell_index=payload.cell_index,
        sandbox_mode=output.sandbox_mode,
        stdout=output.stdout,
        stderr=output.stderr,
        images=output.images,
        error=output.error,
        duration_ms=output.duration_ms,
        timed_out=output.timed_out,
    )


@router.post(
    "/{notebook_id}/heal",
    response_model=NotebookHealResponse,
    dependencies=[Depends(_notebook_heal_rate_limit)],
)
async def heal_notebook_cell(
    notebook_id: UUID,
    payload: NotebookHealRequest,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> NotebookHealResponse:
    result = await NotebookService(session).heal_notebook_cell(
        notebook_id,
        current_user.user_id,
        cell_index=payload.cell_index,
        source=payload.source,
        traceback=payload.traceback,
    )
    return NotebookHealResponse(**result)
