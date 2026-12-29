import json
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import FileResponse, RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from db.session import get_db_session, get_read_db_session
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
from services.token_service import enforce_daily_token_quota
from utils.auth import AuthenticatedUser, get_current_user
from utils.chat_cache import (
    get_cached_project_notebooks,
    set_cached_project_notebooks,
)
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
    await enforce_daily_token_quota(session, current_user.user_id)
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
    session: AsyncSession = Depends(get_read_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> list[NotebookResponse]:
    # Verify project ownership via cached/DB lookup inside service first, then cache list payload.
    from services.project_service import ProjectService

    project = await ProjectService(session).get_project_for_user(project_id, current_user.user_id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    cached = await get_cached_project_notebooks(project_id)
    if cached is not None:
        return [NotebookResponse(**item) for item in cached]
    notebooks = await NotebookService(session).list_notebooks_for_project(project_id, current_user.user_id)
    items = [NotebookResponse.model_validate(nb) for nb in notebooks]
    await set_cached_project_notebooks(project_id, [item.model_dump(mode="json") for item in items])
    return items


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


@router.get("/shared/{share_token}", response_model=SharedNotebookResponse)
async def get_shared_notebook(
    share_token: str,
    response: Response,
    session: AsyncSession = Depends(get_db_session),
) -> SharedNotebookResponse:
    response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
    response.headers["Cache-Control"] = "public, max-age=10, s-maxage=15, must-revalidate"
    data = await NotebookService(session).get_shared_notebook(share_token)
    return SharedNotebookResponse(**data)


@router.get("/{notebook_id}", response_model=NotebookDetailResponse)
async def get_notebook_detail(
    notebook_id: UUID,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_read_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> NotebookDetailResponse | Response:
    notebook, content = await NotebookService(session).get_notebook_detail(notebook_id, current_user.user_id)
    etag = f'W/"nb-{notebook.notebook_id}-v{notebook.version}-{int(bool(notebook.is_public))}"'
    headers = {
        "Cache-Control": "private, max-age=300",
        "ETag": etag,
    }
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers=headers)
    for k, v in headers.items():
        response.headers[k] = v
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


@router.get("/{notebook_id}/export-colab")
async def export_notebook_colab(
    notebook_id: UUID,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> Response:
    """Export notebook enhanced with a Colab / Kaggle GPU setup & dataset download cell."""
    import json as _json
    import nbformat

    from services.dataset_service import DatasetService
    from utils.storage import create_presigned_download_url_async, is_s3_configured, is_s3_path

    notebook, content = await NotebookService(session).get_notebook_detail(notebook_id, current_user.user_id)
    nb = nbformat.from_dict(content)
    nb.metadata.setdefault("accelerator", "GPU")
    nb.metadata.setdefault("colab", {"gpuType": "T4", "provenance": []})

    dataset_name = "dataset"
    download_snippet = (
        "# Upload your dataset file using the Colab file picker if it is not already present:\n"
        "from pathlib import Path\n"
        "print('Place your dataset file in the working directory before running the next cells.')\n"
    )
    try:
        ds = await DatasetService(session).get_latest_dataset_for_download(notebook.project_id, current_user.user_id)
        dataset_name = Path(ds.file_name).name.replace('"', "").replace("'", "")
        if is_s3_path(ds.file_path) and is_s3_configured():
            signed_url = await create_presigned_download_url_async(
                ds.file_path,
                filename=dataset_name,
                expires_in=3600,
            )
            download_snippet = (
                f"DATASET_FILE = {dataset_name!r}\n"
                f"DATASET_URL = {signed_url!r}\n"
                "import urllib.request, os, zipfile\n"
                "if not os.path.exists(DATASET_FILE):\n"
                "    print(f'Downloading {DATASET_FILE}...')\n"
                "    urllib.request.urlretrieve(DATASET_URL, DATASET_FILE)\n"
                "if DATASET_FILE.lower().endswith('.zip'):\n"
                "    with zipfile.ZipFile(DATASET_FILE, 'r') as zf:\n"
                "        zf.extractall('data')\n"
                "    print('Extracted archive to ./data')\n"
            )
        else:
            download_snippet = (
                f"DATASET_FILE = {dataset_name!r}\n"
                "# Upload this file from Omnix into Colab Files (or mount Google Drive).\n"
                "import os\n"
                "if not os.path.exists(DATASET_FILE):\n"
                "    try:\n"
                "        from google.colab import files\n"
                "        files.upload()\n"
                "    except ImportError:\n"
                "        print(f'Please copy {DATASET_FILE} into the working directory.')\n"
            )
    except HTTPException:
        pass

    gpu_md = nbformat.v4.new_markdown_cell(
        "## GPU Setup (Google Colab / Kaggle)\n"
        "This notebook was exported from **Omnix** for accelerated GPU training. "
        "In Colab, open **Runtime → Change runtime type → T4 GPU** before running."
    )
    gpu_code = nbformat.v4.new_code_cell(
        "# 1) Verify GPU availability\n"
        "import torch\n"
        "device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')\n"
        "print('Using device:', device, ('— ' + torch.cuda.get_device_name(0)) if torch.cuda.is_available() else '')\n\n"
        "# 2) Fetch dataset\n"
        + download_snippet
    )
    nb.cells = [gpu_md, gpu_code, *nb.cells]

    base_name = (Path(notebook.notebook_path).stem or f"notebook_v{notebook.version}").replace('"', "")
    filename = f"{base_name}_colab_gpu.ipynb"
    payload = _json.dumps(nb, indent=2)
    return Response(
        content=payload,
        media_type="application/x-ipynb+json",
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
    await enforce_daily_token_quota(session, current_user.user_id)
    result = await NotebookService(session).heal_notebook_cell(
        notebook_id,
        current_user.user_id,
        cell_index=payload.cell_index,
        source=payload.source,
        traceback=payload.traceback,
    )
    return NotebookHealResponse(**result)
