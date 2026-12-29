import asyncio
import json
import secrets
from pathlib import Path
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload, undefer

from constants import MAX_PROJECTS_PER_USER
from models.chat import ChatMessage, ChatSession
from models.notebook import Notebook
from models.project import Project
from utils.chat_cache import (
    cache_delete_keys,
    cache_get_json,
    cache_set_json,
    invalidate_chat_cache,
    invalidate_dataset_cache,
    invalidate_project_notebooks_cache,
    invalidate_shared_project_cache,
    invalidate_user_projects_cache,
    notebook_detail_cache_key,
    shared_project_cache_key,
)
from utils.slug_generator import generate_project_slug
from utils.storage import (
    delete_storage_object_async,
    is_s3_configured,
    is_s3_path,
    resolve_storage_path,
    stream_s3_object,
)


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
        await invalidate_user_projects_cache(user_id)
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
        await invalidate_user_projects_cache(user_id)
        if project.share_token:
            await invalidate_shared_project_cache(project.share_token, revoked=False)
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

        share_token = project.share_token
        notebook_ids = [nb.notebook_id for nb in project.notebooks]
        await self.session.delete(project)
        await self.session.commit()

        await invalidate_user_projects_cache(user_id)
        await invalidate_dataset_cache(project_id)
        await invalidate_chat_cache(project_id=project_id, user_id=user_id)
        await invalidate_project_notebooks_cache(project_id)
        if share_token:
            await invalidate_shared_project_cache(share_token, revoked=True)
        if notebook_ids:
            await cache_delete_keys(*(notebook_detail_cache_key(nid) for nid in notebook_ids))

        if paths_to_delete:
            await asyncio.gather(
                *(delete_storage_object_async(path, allowed_user_id=user_id) for path in paths_to_delete),
                return_exceptions=True,
            )

        return True

    async def enable_share(self, project_id: UUID, user_id: str) -> Project | None:
        project = await self.get_project_for_user(project_id, user_id)
        if not project:
            return None
        if not project.share_token:
            project.share_token = secrets.token_urlsafe(24)
        project.is_public = True
        await self.session.commit()
        await self.session.refresh(project)
        await invalidate_user_projects_cache(user_id)
        await invalidate_shared_project_cache(project.share_token, revoked=False)
        return project

    async def disable_share(self, project_id: UUID, user_id: str) -> Project | None:
        project = await self.get_project_for_user(project_id, user_id)
        if not project:
            return None
        old_token = project.share_token
        project.share_token = None
        project.is_public = False
        await self.session.commit()
        await self.session.refresh(project)
        await invalidate_user_projects_cache(user_id)
        if old_token:
            await invalidate_shared_project_cache(old_token, revoked=True)
        return project

    async def get_shared_workspace(self, share_token: str) -> dict | None:
        """Return ONLY notebook versions and chat messages for a publicly shared project."""
        cache_key = shared_project_cache_key(share_token)
        cached = await cache_get_json(cache_key)
        if isinstance(cached, dict):
            if cached.get("revoked"):
                return None
            return cached

        project = await self.session.scalar(
            select(Project).where(
                Project.share_token == share_token,
                Project.is_public.is_(True),
            )
        )
        if not project:
            return None

        notebooks = list(
            (
                await self.session.scalars(
                    select(Notebook)
                    .options(undefer(Notebook.content))
                    .where(Notebook.project_id == project.project_id)
                    .order_by(Notebook.version.desc())
                    .limit(10)
                )
            ).all()
        )

        notebook_items: list[dict] = []
        seen_versions: set[int] = set()
        for nb in notebooks:
            if nb.version in seen_versions:
                continue
            content: dict | None = None
            if nb.content is not None:
                content = nb.content
            elif is_s3_path(nb.notebook_path) and is_s3_configured():
                try:
                    raw_bytes = await asyncio.to_thread(
                        lambda p=nb.notebook_path: b"".join(stream_s3_object(p))
                    )
                    content = json.loads(raw_bytes.decode("utf-8"))
                except Exception:
                    content = None
            else:
                try:
                    resolved = resolve_storage_path(nb.notebook_path, allowed_user_id=project.user_id)
                    path_obj = Path(resolved)
                    if path_obj.exists():
                        raw_text = await asyncio.to_thread(path_obj.read_text, encoding="utf-8")
                        content = json.loads(raw_text)
                except Exception:
                    content = None

            if not isinstance(content, dict):
                continue

            from services.notebook_service import _extract_target_from_unsplit, _sanitize_unsplit_notebook_content

            content = _sanitize_unsplit_notebook_content(content)
            seen_versions.add(nb.version)
            nb_meta = nb.notebook_metadata if isinstance(nb.notebook_metadata, dict) else {}
            raw_target = nb_meta.get("target_column")
            clean_target = (
                (_extract_target_from_unsplit(raw_target) or raw_target)
                if isinstance(raw_target, str)
                else raw_target
            )
            notebook_items.append(
                {
                    "version": nb.version,
                    "problem_type": nb_meta.get("problem_type"),
                    "target_column": clean_target,
                    "created_at": nb.created_at,
                    "content": content,
                }
            )

        session_ids = list(
            (
                await self.session.scalars(
                    select(ChatSession.session_id).where(ChatSession.project_id == project.project_id)
                )
            ).all()
        )
        messages: list[dict] = []
        if session_ids:
            chat_rows = list(
                (
                    await self.session.scalars(
                        select(ChatMessage)
                        .where(ChatMessage.session_id.in_(session_ids))
                        .order_by(
                            ChatMessage.session_id.asc(),
                            ChatMessage.seq_num.asc(),
                            ChatMessage.created_at.asc(),
                        )
                        .limit(500)
                    )
                ).all()
            )
            for row in chat_rows:
                role = row.role.value.lower() if hasattr(row.role, "value") else str(row.role).lower()
                msg_status = row.status.value if hasattr(row.status, "value") else (str(row.status) if row.status else None)
                content = row.content or ""
                if role == "assistant" and not content.strip():
                    if msg_status == "FAILED":
                        content = "⚠️ Reply failed before finishing (LLM provider timeout or error)."
                    elif msg_status == "CANCELLED":
                        content = "Reply was stopped before finishing."
                    elif msg_status == "STREAMING":
                        content = "Reply was interrupted before finishing."
                    else:
                        # Skip empty assistant placeholders with no reply content
                        continue
                messages.append(
                    {
                        "role": role,
                        "content": content,
                        "status": msg_status,
                        "created_at": row.created_at,
                    }
                )

        raw_name = (project.metadata_json or {}).get("name") if isinstance(project.metadata_json, dict) else None
        project_name = str(raw_name).strip() if raw_name and str(raw_name).strip() else "Shared Workspace"

        payload = {
            "project_name": project_name,
            "notebooks": notebook_items,
            "messages": messages,
        }
        await cache_set_json(cache_key, payload, ttl_seconds=300)
        return payload
