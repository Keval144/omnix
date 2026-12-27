from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from constants import MAX_PROJECTS_PER_USER
from models.project import Project
from utils.slug_generator import generate_project_slug
from utils.storage import delete_storage_object_async


class ProjectLimitExceededError(Exception):
    pass


class ProjectService:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def create_project(self, user_id: str, metadata: dict | None = None) -> Project:
        project_count = await self.session.scalar(
            select(func.count(Project.project_id)).where(Project.user_id == user_id)
        )
        if (project_count or 0) >= MAX_PROJECTS_PER_USER:
            raise ProjectLimitExceededError(f"Each user can only create {MAX_PROJECTS_PER_USER} projects")

        project = Project(
            user_id=user_id,
            project_slug=await generate_project_slug(self.session),
            metadata_json=metadata,
        )
        self.session.add(project)
        await self.session.commit()
        await self.session.refresh(project)
        return project

    async def get_project_for_user(self, project_id, user_id: str) -> Project | None:
        result = await self.session.scalar(
            select(Project).where(Project.project_id == project_id, Project.user_id == user_id)
        )
        return result

    async def get_projects(self, user_id: str) -> list[Project]:
        result = await self.session.scalars(
            select(Project).where(Project.user_id == user_id).order_by(Project.created_at.desc())
        )
        return list(result.all())

    async def update_project(self, project_id: UUID, user_id: str, metadata: dict) -> Project | None:
        project = await self.get_project_for_user(project_id, user_id)
        if not project:
            return None

        merged = dict(project.metadata_json or {})
        merged.update(metadata)
        project.metadata_json = merged
        await self.session.commit()
        await self.session.refresh(project)
        return project

    async def delete_project(self, project_id: UUID, user_id: str) -> bool:
        project = await self.session.scalar(
            select(Project)
            .options(
                selectinload(Project.datasets),
                selectinload(Project.notebooks),
                selectinload(Project.chat_sessions),
            )
            .where(Project.project_id == project_id, Project.user_id == user_id)
        )
        if not project:
            return False

        paths_to_delete: set[str] = set()
        if project.dataset_path:
            paths_to_delete.add(project.dataset_path)
        if project.notebook_path:
            paths_to_delete.add(project.notebook_path)
        for dataset in project.datasets:
            if dataset.file_path:
                paths_to_delete.add(dataset.file_path)
        for notebook in project.notebooks:
            if notebook.notebook_path:
                paths_to_delete.add(notebook.notebook_path)

        await self.session.delete(project)
        await self.session.commit()

        for path in paths_to_delete:
            await delete_storage_object_async(path, allowed_user_id=user_id)

        return True
