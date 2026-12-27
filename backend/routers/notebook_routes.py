import json
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import FileResponse, RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from db.session import get_db_session
from models.notebook import Notebook
from schemas.notebook_schema import (
    NotebookDetailResponse,
    NotebookDownloadUrlResponse,
    NotebookGenerateRequest,
    NotebookResponse,
)
from services.notebook_service import NotebookService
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
        return Response(
            content=json.dumps(notebook.content, indent=2),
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
