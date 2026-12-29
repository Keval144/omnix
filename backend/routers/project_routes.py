from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from db.session import get_db_session, get_read_db_session
from schemas.project_schema import (
    ProjectCreate,
    ProjectResponse,
    ProjectShareResponse,
    ProjectUpdate,
    SharedProjectResponse,
)
from services.project_service import ProjectLimitExceededError, ProjectService
from utils.auth import AuthenticatedUser, get_current_user
from utils.chat_cache import (
    get_cached_user_project,
    get_cached_user_projects,
    set_cached_user_project,
    set_cached_user_projects,
)

router = APIRouter(prefix="/projects", tags=["projects"])


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
async def create_project(
    payload: ProjectCreate,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ProjectResponse:
    service = ProjectService(session)
    metadata = payload.metadata.model_dump(exclude_none=True) if payload.metadata else None
    try:
        project = await service.create_project(current_user.user_id, metadata)
    except ProjectLimitExceededError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return ProjectResponse.model_validate(project)


@router.get("/shared/{share_token}", response_model=SharedProjectResponse)
async def get_shared_project(
    share_token: str,
    response: Response,
    session: AsyncSession = Depends(get_db_session),
) -> SharedProjectResponse:
    response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
    response.headers["Cache-Control"] = "public, max-age=10, s-maxage=15, must-revalidate"
    service = ProjectService(session)
    data = await service.get_shared_workspace(share_token)
    if not data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Shared workspace is private or link has been revoked",
        )
    return SharedProjectResponse(**data)


@router.get("/{project_id}", response_model=ProjectResponse)
async def get_project(
    project_id: UUID,
    session: AsyncSession = Depends(get_read_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ProjectResponse:
    cached = await get_cached_user_project(current_user.user_id, project_id)
    if cached is not None:
        return ProjectResponse(**cached)
    service = ProjectService(session)
    project = await service.get_project_for_user(project_id, current_user.user_id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    resp = ProjectResponse.model_validate(project)
    await set_cached_user_project(current_user.user_id, project_id, resp.model_dump(mode="json"))
    return resp


@router.get("", response_model=list[ProjectResponse])
async def get_projects(
    session: AsyncSession = Depends(get_read_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> list[ProjectResponse]:
    cached = await get_cached_user_projects(current_user.user_id)
    if cached is not None:
        return [ProjectResponse(**item) for item in cached]
    service = ProjectService(session)
    projects = await service.get_projects(current_user.user_id)
    items = [ProjectResponse.model_validate(p) for p in projects]
    await set_cached_user_projects(
        current_user.user_id, [item.model_dump(mode="json") for item in items]
    )
    return items


@router.patch("/{project_id}", response_model=ProjectResponse)
async def update_project(
    project_id: UUID,
    payload: ProjectUpdate,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ProjectResponse:
    service = ProjectService(session)
    metadata = payload.metadata.model_dump(exclude_none=True)
    project = await service.update_project(project_id, current_user.user_id, metadata)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    return ProjectResponse.model_validate(project)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(
    project_id: UUID,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> Response:
    service = ProjectService(session)
    deleted = await service.delete_project(project_id, current_user.user_id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{project_id}/share", response_model=ProjectShareResponse)
async def enable_project_share(
    project_id: UUID,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ProjectShareResponse:
    service = ProjectService(session)
    project = await service.enable_share(project_id, current_user.user_id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    return ProjectShareResponse(
        project_id=project.project_id,
        share_token=project.share_token,
        is_public=project.is_public,
    )


@router.delete("/{project_id}/share", response_model=ProjectShareResponse)
async def disable_project_share(
    project_id: UUID,
    session: AsyncSession = Depends(get_db_session),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ProjectShareResponse:
    service = ProjectService(session)
    project = await service.disable_share(project_id, current_user.user_id)
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    return ProjectShareResponse(
        project_id=project.project_id,
        share_token=None,
        is_public=False,
    )
