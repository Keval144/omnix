import asyncio
import hashlib
import json
import logging
import re
import secrets
from pathlib import Path
from uuid import UUID

import nbformat
from fastapi import HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import undefer

from config import get_settings
from llm.iflow_client import IFlowClient
from models.dataset import Dataset
from models.notebook import Notebook
from models.project import Project
from models.token import TokenRequestType
from prompts.notebook_prompts import (
    build_notebook_prompt,
    get_notebook_sections,
    get_section_description,
)
from services.chat_tools import (
    PREFERENCES_METADATA_KEY,
    extract_preferences_from_metadata,
    merge_preferences,
)
from services.dataset_analyzer import analyze_dataset_async, summary_looks_unsplit
from services.project_service import ProjectService
from services.rag_service import retrieve_ml_context
from services.token_service import TokenService
from utils.chat_cache import (
    cache_get_json,
    cache_set_json,
    invalidate_project_notebooks_cache,
    invalidate_shared_project_cache,
    invalidate_user_projects_cache,
    notebook_detail_cache_key,
)
from utils.token_counter import count_tokens
from utils.storage import (
    build_storage_key,
    create_presigned_download_url_async,
    delete_storage_object_async,
    is_s3_configured,
    is_s3_path,
    put_bytes_to_s3_async,
    resolve_storage_path,
    stream_s3_object,
)

logger = logging.getLogger(__name__)

MAX_NOTEBOOK_VERSIONS_PER_PROJECT = 10


def _shared_notebook_cache_key(share_token: str) -> str:
    return f"omnix:shared_notebook:{share_token}"


def _notebook_content_cache_key(
    file_name: str,
    column_names: list,
    target_column: str | None,
    problem_type: str,
    instructions: str | None,
    domain: str = "tabular",
    modality: str = "tabular",
) -> str:
    raw = json.dumps(
        {
            "v": 3,
            "file": file_name,
            "cols": [str(c) for c in column_names],
            "target": target_column or "",
            "problem": problem_type,
            "domain": domain,
            "modality": modality,
            "instructions": (instructions or "").strip(),
        },
        sort_keys=True,
    )
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]
    return f"omnix:notebook_sections:{digest}"


def _extract_target_from_unsplit(value: str) -> str | None:
    """If value is a delimited header like 'id;age;...;cardio', return the final column ('cardio')."""
    if not isinstance(value, str):
        return None
    for delim in (";", "\t", "|"):
        if delim in value:
            parts = [p.strip() for p in value.split(delim) if p.strip()]
            if len(parts) > 1:
                return parts[-1]
    return None


def _sanitize_unsplit_notebook_content(content: dict) -> dict:
    """Guard against legacy .ipynb cells that baked an unsplit delimited header as target_col."""
    if not isinstance(content, dict):
        return content
    cells = content.get("cells")
    if not isinstance(cells, list):
        return content

    pattern = re.compile(
        r"""(\btarget(?:_col|_column)?\s*=\s*)(['"])([^'"]+[;\t|][^'"]+)\2"""
    )

    def _replace_match(m: re.Match) -> str:
        resolved = _extract_target_from_unsplit(m.group(3))
        if not resolved:
            return m.group(0)
        return f"{m.group(1)}{m.group(2)}{resolved}{m.group(2)}"

    for cell in cells:
        if not isinstance(cell, dict) or cell.get("cell_type") != "code":
            continue
        src = cell.get("source")
        if isinstance(src, str):
            cell["source"] = pattern.sub(_replace_match, src)
        elif isinstance(src, list):
            cell["source"] = [
                pattern.sub(_replace_match, line) if isinstance(line, str) else line
                for line in src
            ]
    return content


def _sanitize_llm_notebook_sections(sections: dict, effective_target: str | None) -> dict:
    """Ensure LLM-returned Python code never uses an unsplit delimited header as target_col."""
    if not isinstance(sections, dict):
        return sections
    fallback_target = effective_target or "target"
    pattern = re.compile(
        r"""(\btarget(?:_col|_column)?\s*=\s*)(['"])([^'"]+[;\t|][^'"]+)\2"""
    )

    cleaned: dict = {}
    for key, val in sections.items():
        if isinstance(val, str):
            cleaned[key] = pattern.sub(
                lambda m: f"{m.group(1)}{m.group(2)}{_extract_target_from_unsplit(m.group(3)) or fallback_target}{m.group(2)}",
                val,
            )
        else:
            cleaned[key] = val
    return cleaned


def _parse_llm_sections(raw_response: str) -> dict:
    """Parse JSON sections from LLM output, stripping optional markdown code fences."""
    cleaned = raw_response.strip()
    fence_match = re.search(r"```(?:json)?\s*(.*?)\s*```", cleaned, re.DOTALL)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    parsed = json.loads(cleaned)
    if not isinstance(parsed, dict):
        raise ValueError("LLM notebook response must be a JSON object")
    return parsed


def notebook_to_python_script(content: dict, title: str = "Generated ML Pipeline") -> str:
    """Convert an .ipynb JSON dict into a clean, runnable Python script."""
    lines: list[str] = [
        f'"""',
        f"{title}",
        "Exported from Omnix as a standalone Python script.",
        '"""',
        "",
    ]
    cells = content.get("cells") or []
    code_idx = 0
    for cell in cells:
        cell_type = cell.get("cell_type")
        raw_source = cell.get("source", "")
        source = "".join(raw_source) if isinstance(raw_source, list) else str(raw_source)
        source = source.strip("\n")
        if not source.strip():
            continue

        if cell_type == "markdown":
            lines.append("# " + "=" * 70)
            for md_line in source.splitlines():
                lines.append(f"# {md_line}" if md_line.strip() else "#")
            lines.append("")
        elif cell_type == "code":
            code_idx += 1
            lines.append(f"# %% [Cell {code_idx}]")
            for code_line in source.splitlines():
                # Comment out Jupyter magics so the script remains valid Python.
                if code_line.lstrip().startswith(("%", "!")):
                    lines.append(f"# {code_line}")
                else:
                    lines.append(code_line)
            lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def _summarize_previous_notebook(
    previous_notebook: Notebook,
    content: dict | None,
    max_chars: int = 1600,
) -> str:
    """Build a compact internal summary of the previous notebook version for prompt-only iteration."""
    meta = previous_notebook.notebook_metadata if isinstance(previous_notebook.notebook_metadata, dict) else {}
    lines: list[str] = [f"Previous version: v{previous_notebook.version}"]
    prev_problem = meta.get("problem_type")
    prev_target = meta.get("target_column")
    if prev_problem:
        lines.append(f"Previous problem type: {prev_problem}")
    if prev_target:
        lines.append(f"Previous target column: {prev_target}")

    cells = content.get("cells") if isinstance(content, dict) else None
    if isinstance(cells, list) and cells:
        headlines: list[str] = []
        current_heading: str | None = None
        section_notes: list[str] = []

        for cell in cells:
            if not isinstance(cell, dict):
                continue
            source = cell.get("source", "")
            text = "".join(str(part) for part in source) if isinstance(source, list) else str(source)
            cell_type = cell.get("cell_type")

            if cell_type == "markdown":
                for raw_line in text.splitlines():
                    stripped = raw_line.strip()
                    if stripped.startswith("#"):
                        heading = stripped.lstrip("#").strip()
                        if heading:
                            current_heading = heading[:120]
                            headlines.append(current_heading)
                            break
            elif cell_type == "code":
                # Grab up to 2 concise intent comments from the code cell.
                hints: list[str] = []
                for raw_line in text.splitlines():
                    stripped = raw_line.strip()
                    if not stripped:
                        continue
                    if stripped.startswith("#"):
                        comment = stripped.lstrip("#").strip()
                        if len(comment) >= 8:
                            hints.append(comment[:120])
                    if len(hints) >= 2:
                        break
                if hints:
                    prefix = f"[{current_heading}] " if current_heading else ""
                    section_notes.append(f"- {prefix}{'; '.join(hints)}")

        if headlines:
            lines.append("Previous section headlines:")
            for h in headlines[:12]:
                lines.append(f"- {h}")
        if section_notes:
            lines.append("What previous version attempted:")
            lines.extend(section_notes[:8])

    summary = "\n".join(lines).strip()
    if len(summary) > max_chars:
        summary = summary[: max_chars - 3].rstrip() + "..."
    return summary


class NotebookService:
    def __init__(self, session: AsyncSession):
        self.session = session
        self.project_service = ProjectService(session)

    async def generate_notebook(
        self,
        project_id: UUID,
        user_id: str,
        target_column: str | None = None,
        problem_type: str | None = None,
        instructions: str | None = None,
    ) -> Notebook:
        # Lock the project row so concurrent generate requests cannot allocate the same version number (e.g. two v1 rows).
        project = await self.session.scalar(
            select(Project)
            .where(Project.project_id == project_id, Project.user_id == user_id)
            .with_for_update()
        )
        if not project:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        latest_dataset = None
        if project.dataset_path:
            latest_dataset = await self.session.scalar(
                select(Dataset)
                .where(
                    Dataset.project_id == project.project_id,
                    Dataset.file_path == project.dataset_path,
                )
                .order_by(Dataset.uploaded_at.desc())
                .limit(1)
            )
        if not latest_dataset:
            latest_dataset = await self.session.scalar(
                select(Dataset)
                .where(Dataset.project_id == project.project_id)
                .order_by(Dataset.uploaded_at.desc())
                .limit(1)
            )
        if not latest_dataset:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Upload a dataset before generating notebook",
            )

        previous_notebook = await self.session.scalar(
            select(Notebook)
            .options(undefer(Notebook.content))
            .where(Notebook.project_id == project.project_id)
            .order_by(Notebook.version.desc())
            .limit(1)
        )
        next_version = (previous_notebook.version if previous_notebook else 0) + 1

        previous_version_context: str | None = None
        if previous_notebook is not None:
            prev_content = await self._load_notebook_content_safe(previous_notebook, user_id)
            previous_version_context = _summarize_previous_notebook(previous_notebook, prev_content)

        clean_target = target_column.strip() if target_column and target_column.strip() else None
        clean_problem_type = problem_type.strip() if problem_type and problem_type.strip() else None
        saved_preferences = extract_preferences_from_metadata(project.metadata_json)
        new_dialog_prefs: list[str] = []
        if instructions and instructions.strip():
            for line in instructions.strip().splitlines():
                stripped = line.lstrip("-* ").strip()
                if stripped:
                    new_dialog_prefs.append(stripped)
        if new_dialog_prefs:
            merged_prefs = merge_preferences(saved_preferences, new_dialog_prefs)
            if merged_prefs != saved_preferences:
                updated_meta = dict(project.metadata_json) if isinstance(project.metadata_json, dict) else {}
                updated_meta[PREFERENCES_METADATA_KEY] = merged_prefs
                project.metadata_json = updated_meta
                saved_preferences = merged_prefs
        if len(saved_preferences) == 1:
            clean_instructions = saved_preferences[0]
        elif saved_preferences:
            clean_instructions = "\n".join(f"- {pref}" for pref in saved_preferences)
        else:
            clean_instructions = None

        usage_tokens: dict[str, int] = {}
        quality_report: dict = {}
        notebook_node, effective_target, effective_problem_type = await self._build_notebook_async(
            latest_dataset.file_path,
            latest_dataset.file_name,
            latest_dataset.summary,
            allowed_user_id=user_id,
            target_column=clean_target,
            problem_type_override=clean_problem_type,
            instructions=clean_instructions,
            previous_version_context=previous_version_context,
            usage_tokens_out=usage_tokens,
            quality_report_out=quality_report,
        )
        notebook_tokens = int(usage_tokens.get("total_tokens") or 0)
        if notebook_tokens > 0:
            try:
                await TokenService(self.session).increment_tokens(
                    user_id=user_id,
                    project_id=project.project_id,
                    tokens_used=notebook_tokens,
                    request_type=TokenRequestType.NOTEBOOK,
                )
            except Exception as exc:
                logger.warning(f"Failed to record NOTEBOOK token usage for {user_id}: {exc}")
        notebook_json_text = nbformat.writes(notebook_node)
        filename = f"notebook_v{next_version}.ipynb"

        uploaded_s3_uri: str | None = None
        notebooks_prefix = get_settings().notebooks_prefix
        if is_s3_configured():
            storage_key = build_storage_key(notebooks_prefix, user_id, project.project_slug, filename)
            uploaded_s3_uri = await put_bytes_to_s3_async(
                storage_key,
                notebook_json_text.encode("utf-8"),
                content_type="application/x-ipynb+json",
            )
            stored_path = uploaded_s3_uri
            notebook_content = None
        else:
            # Virtual path keeps frontend filename extraction working without writing .ipynb files to disk.
            stored_path = f"/{notebooks_prefix}/{project.project_slug}/{filename}"
            notebook_content = json.loads(notebook_json_text)

        target_label = f" predicting '{effective_target}'" if effective_target else ""
        problem_label = effective_problem_type.replace("_", " ").capitalize()
        auto_description = f"{problem_label} pipeline{target_label} on {latest_dataset.file_name}."

        metadata: dict = {
            "source_dataset": latest_dataset.file_name,
            "problem_type": effective_problem_type,
            "description": clean_instructions or auto_description,
        }
        if quality_report:
            metadata["generation_source"] = quality_report.get("generation_source", "unknown")
            metadata["quality_score"] = quality_report.get("quality_score")
            if quality_report.get("repaired_sections"):
                metadata["repaired_sections"] = quality_report["repaired_sections"]
            if quality_report.get("quality_issues"):
                metadata["quality_issues"] = quality_report["quality_issues"][:10]
        if effective_target:
            metadata["target_column"] = effective_target
        if clean_instructions:
            metadata["instructions"] = clean_instructions

        notebook_record = Notebook(
            project_id=project.project_id,
            notebook_path=stored_path,
            version=next_version,
            notebook_metadata=metadata,
            content=notebook_content,
        )

        try:
            self.session.add(notebook_record)
            project.notebook_path = stored_path
            await self.session.flush()

            pruned_paths = await self._prune_old_versions(project.project_id)
            await self.session.commit()
            await self.session.refresh(notebook_record)
        except Exception:
            await self.session.rollback()
            if uploaded_s3_uri:
                await delete_storage_object_async(uploaded_s3_uri)
            raise

        for pruned_path in pruned_paths:
            if is_s3_path(pruned_path):
                await delete_storage_object_async(pruned_path)

        await invalidate_project_notebooks_cache(project.project_id)
        await invalidate_user_projects_cache(user_id)
        if project.share_token:
            await invalidate_shared_project_cache(project.share_token, revoked=False)

        return notebook_record

    async def _prune_old_versions(self, project_id: UUID) -> list[str]:
        keep_ids_subq = (
            select(Notebook.notebook_id)
            .where(Notebook.project_id == project_id)
            .order_by(Notebook.version.desc())
            .limit(MAX_NOTEBOOK_VERSIONS_PER_PROJECT)
        )
        old_rows = (
            await self.session.execute(
                select(Notebook.notebook_id, Notebook.notebook_path).where(
                    Notebook.project_id == project_id,
                    Notebook.notebook_id.notin_(keep_ids_subq),
                )
            )
        ).all()
        if not old_rows:
            return []

        old_ids = [row[0] for row in old_rows]
        old_paths = [row[1] for row in old_rows if row[1]]
        await self.session.execute(
            delete(Notebook).where(Notebook.notebook_id.in_(old_ids))
        )
        return old_paths

    async def get_notebook_for_download(self, notebook_path: str, user_id: str) -> Notebook:
        stmt = (
            select(Notebook)
            .options(undefer(Notebook.content))
            .join(Project, Notebook.project_id == Project.project_id)
            .where(
                Project.user_id == user_id,
                Notebook.notebook_path == notebook_path,
            )
            .order_by(Notebook.version.desc())
            .limit(1)
        )
        notebook = await self.session.scalar(stmt)
        if not notebook:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notebook not found")
        return notebook

    async def get_notebook_by_id_for_download(self, notebook_id: UUID, user_id: str) -> Notebook:
        stmt = (
            select(Notebook)
            .options(undefer(Notebook.content))
            .join(Project, Notebook.project_id == Project.project_id)
            .where(
                Project.user_id == user_id,
                Notebook.notebook_id == notebook_id,
            )
            .limit(1)
        )
        notebook = await self.session.scalar(stmt)
        if not notebook:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notebook not found")
        return notebook

    async def get_notebook_download_url(
        self, notebook_path: str, user_id: str
    ) -> tuple[str | None, str]:
        notebook = await self.get_notebook_for_download(notebook_path, user_id)
        filename = Path(notebook.notebook_path).name or f"notebook_v{notebook.version}.ipynb"
        if is_s3_path(notebook.notebook_path) and is_s3_configured():
            url = await create_presigned_download_url_async(
                notebook.notebook_path,
                filename=filename,
                content_type="application/x-ipynb+json",
            )
            return url, filename
        return None, filename

    async def list_notebooks_for_project(self, project_id: UUID, user_id: str) -> list[Notebook]:
        # Read-only lookup: never hold a FOR UPDATE row lock on GET requests.
        project = await self.session.scalar(
            select(Project).where(Project.project_id == project_id, Project.user_id == user_id)
        )
        if not project:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        stmt = (
            select(Notebook)
            .where(Notebook.project_id == project.project_id)
            .order_by(Notebook.version.desc(), Notebook.created_at.desc())
            .limit(MAX_NOTEBOOK_VERSIONS_PER_PROJECT * 2)
        )
        rows = list((await self.session.scalars(stmt)).all())
        # Defensively deduplicate any legacy duplicate version rows (e.g. two v1 records).
        seen_versions: set[int] = set()
        unique_rows: list[Notebook] = []
        for row in rows:
            if row.version in seen_versions:
                continue
            seen_versions.add(row.version)
            unique_rows.append(row)
            if len(unique_rows) >= MAX_NOTEBOOK_VERSIONS_PER_PROJECT:
                break
        return unique_rows

    async def get_notebook_detail(self, notebook_id: UUID, user_id: str) -> tuple[Notebook, dict]:
        notebook = await self.get_notebook_by_id_for_download(notebook_id, user_id)
        detail_key = notebook_detail_cache_key(notebook.notebook_id)
        cached_content = await cache_get_json(detail_key)
        if isinstance(cached_content, dict):
            return notebook, cached_content

        if notebook.content is not None:
            sanitized = _sanitize_unsplit_notebook_content(notebook.content)
            await cache_set_json(detail_key, sanitized, ttl_seconds=86400)
            return notebook, sanitized

        if is_s3_path(notebook.notebook_path) and is_s3_configured():
            raw_bytes = await asyncio.to_thread(
                lambda: b"".join(stream_s3_object(notebook.notebook_path))
            )
            sanitized = _sanitize_unsplit_notebook_content(json.loads(raw_bytes.decode("utf-8")))
            await cache_set_json(detail_key, sanitized, ttl_seconds=86400)
            return notebook, sanitized

        resolved_path = resolve_storage_path(notebook.notebook_path, allowed_user_id=user_id)
        path_obj = Path(resolved_path)
        if not path_obj.exists():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notebook content not found")
        raw_text = await asyncio.to_thread(path_obj.read_text, encoding="utf-8")
        sanitized = _sanitize_unsplit_notebook_content(json.loads(raw_text))
        await cache_set_json(detail_key, sanitized, ttl_seconds=86400)
        return notebook, sanitized

    async def create_share_link(self, notebook_id: UUID, user_id: str) -> Notebook:
        notebook = await self.get_notebook_by_id_for_download(notebook_id, user_id)
        if not notebook.share_token:
            notebook.share_token = secrets.token_urlsafe(24)
        notebook.is_public = True
        await self.session.commit()
        await self.session.refresh(notebook)
        await invalidate_project_notebooks_cache(notebook.project_id)
        return notebook

    async def revoke_share_link(self, notebook_id: UUID, user_id: str) -> None:
        notebook = await self.get_notebook_by_id_for_download(notebook_id, user_id)
        old_token = notebook.share_token
        notebook.share_token = None
        notebook.is_public = False
        await self.session.commit()
        await invalidate_project_notebooks_cache(notebook.project_id)
        if old_token:
            await cache_set_json(_shared_notebook_cache_key(old_token), {"revoked": True}, ttl_seconds=60)

    async def get_shared_notebook(self, share_token: str) -> dict:
        cache_key = _shared_notebook_cache_key(share_token)
        cached = await cache_get_json(cache_key)
        if isinstance(cached, dict):
            if cached.get("revoked"):
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Shared notebook not found or link has been revoked",
                )
            return cached

        notebook = await self.session.scalar(
            select(Notebook)
            .options(undefer(Notebook.content))
            .where(Notebook.share_token == share_token, Notebook.is_public.is_(True))
        )
        if not notebook:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Shared notebook not found or link has been revoked",
            )

        project = await self.session.scalar(
            select(Project).where(Project.project_id == notebook.project_id)
        )
        if not project:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        dataset = await self.session.scalar(
            select(Dataset)
            .where(Dataset.project_id == project.project_id)
            .order_by(Dataset.uploaded_at.desc())
            .limit(1)
        )

        if notebook.content is not None:
            content = notebook.content
        elif is_s3_path(notebook.notebook_path) and is_s3_configured():
            raw_bytes = await asyncio.to_thread(
                lambda: b"".join(stream_s3_object(notebook.notebook_path))
            )
            content = json.loads(raw_bytes.decode("utf-8"))
        else:
            resolved_path = resolve_storage_path(notebook.notebook_path, allowed_user_id=project.user_id)
            path_obj = Path(resolved_path)
            if not path_obj.exists():
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notebook content not found")
            raw_text = await asyncio.to_thread(path_obj.read_text, encoding="utf-8")
            content = json.loads(raw_text)

        project_name = (project.metadata_json or {}).get("name") if isinstance(project.metadata_json, dict) else None
        payload = {
            "notebook_id": notebook.notebook_id,
            "project_slug": project.project_slug,
            "project_name": project_name,
            "version": notebook.version,
            "notebook_metadata": notebook.notebook_metadata,
            "dataset_file_name": dataset.file_name if dataset else project.dataset_file_name,
            "dataset_summary": dataset.summary if dataset else None,
            "created_at": notebook.created_at,
            "content": content,
        }
        await cache_set_json(cache_key, payload, ttl_seconds=600)
        return payload

    async def heal_notebook_cell(
        self,
        notebook_id: UUID,
        user_id: str,
        cell_index: int,
        source: str,
        traceback: str,
    ) -> dict:
        notebook = await self.get_notebook_by_id_for_download(notebook_id, user_id)
        dataset = await self.session.scalar(
            select(Dataset)
            .where(Dataset.project_id == notebook.project_id)
            .order_by(Dataset.uploaded_at.desc())
            .limit(1)
        )
        dataset_ctx = ""
        if dataset and dataset.summary:
            cols = dataset.summary.get("column_names", [])
            dataset_ctx = f"\nDataset: {dataset.file_name}\nColumns: {cols[:50]}\n"

        system_prompt = (
            "You are an expert Python data science debugger. Fix the failing Jupyter notebook cell "
            "so it runs cleanly in Pyodide (browser WebAssembly Python).\n"
            "Rules:\n"
            "- NEVER use urllib, requests, http, urlopen, or download files from external URLs (Pyodide has no raw sockets).\n"
            "- The user's dataset file is already mounted in the current working directory (read it directly with pd.read_csv/pd.read_excel).\n"
            "- Available packages (auto-loaded or via micropip): numpy, pandas, scikit-learn, matplotlib, seaborn, scipy, joblib, statsmodels, openpyxl.\n"
            "- Keep visualizations (seaborn/matplotlib plots) and informative outputs (print / trailing expression like df.head()) intact—do NOT strip them just to silence an error.\n"
            "- Make the smallest safe fix that resolves the error and produces real output.\n"
            'Return ONLY valid JSON: {"patched_source": "...", "explanation": "one short sentence"}.'
        )
        user_prompt = (
            f"Notebook cell #{cell_index} failed during execution.{dataset_ctx}\n"
            f"Original code:\n```python\n{source}\n```\n\n"
            f"Error traceback:\n```\n{traceback[-4000:]}\n```\n\n"
            "Return the minimal fixed Python code in JSON format."
        )
        raw, usage = await IFlowClient.generate_with_usage_async(
            user_prompt,
            system_prompt=system_prompt,
            temperature=0.0,
        )
        heal_tokens = int((usage or {}).get("total_tokens") or 0)
        if heal_tokens <= 0:
            heal_tokens = count_tokens(user_prompt) + count_tokens(raw)
        if heal_tokens > 0:
            try:
                await TokenService(self.session).increment_tokens(
                    user_id=user_id,
                    project_id=notebook.project_id,
                    tokens_used=heal_tokens,
                    request_type=TokenRequestType.HEAL,
                )
                await self.session.commit()
            except Exception as exc:
                logger.warning(f"Failed to record HEAL token usage for {user_id}: {exc}")
        parsed = _parse_llm_sections(raw)
        patched_source = str(parsed.get("patched_source") or "").strip()
        explanation = str(parsed.get("explanation") or "Fixed the reported runtime error.").strip()
        if not patched_source:
            raise ValueError("LLM returned an empty patched cell")
        return {
            "cell_index": cell_index,
            "patched_source": patched_source,
            "explanation": explanation,
        }

    @staticmethod
    def _summary_looks_unsplit(summary: dict | None) -> bool:
        return summary_looks_unsplit(summary)

    async def _load_notebook_content_safe(self, notebook: Notebook, user_id: str) -> dict | None:
        """Best-effort loader for previous notebook JSON; never blocks regeneration on read errors."""
        try:
            if notebook.content is not None:
                return notebook.content
            if is_s3_path(notebook.notebook_path) and is_s3_configured():
                raw_bytes = await asyncio.to_thread(
                    lambda: b"".join(stream_s3_object(notebook.notebook_path))
                )
                return json.loads(raw_bytes.decode("utf-8"))
            resolved_path = resolve_storage_path(notebook.notebook_path, allowed_user_id=user_id)
            path_obj = Path(resolved_path)
            if path_obj.exists():
                raw_text = await asyncio.to_thread(path_obj.read_text, encoding="utf-8")
                return json.loads(raw_text)
        except Exception as exc:
            logger.warning(f"Could not read previous notebook v{notebook.version} for iteration context: {exc}")
        return None

    @staticmethod
    async def _build_notebook_async(
        dataset_path: str,
        display_file_name: str,
        cached_summary: dict | None = None,
        allowed_user_id: str | None = None,
        target_column: str | None = None,
        problem_type_override: str | None = None,
        instructions: str | None = None,
        previous_version_context: str | None = None,
        usage_tokens_out: dict[str, int] | None = None,
        quality_report_out: dict | None = None,
    ) -> tuple[nbformat.NotebookNode, str | None, str]:
        is_complex_cached = bool(
            isinstance(cached_summary, dict)
            and cached_summary.get("modality") in {"image", "audio", "video", "array", "archive"}
        )
        if is_complex_cached or (
            cached_summary
            and cached_summary.get("column_names")
            and not NotebookService._summary_looks_unsplit(cached_summary)
        ):
            dataset_info = dict(cached_summary)
            file_name = display_file_name or Path(dataset_path).name
        elif is_s3_path(dataset_path):
            dataset_info = dict(await analyze_dataset_async(dataset_path))
            file_name = display_file_name or Path(dataset_path).name
        else:
            resolved_dataset_path = resolve_storage_path(dataset_path, allowed_user_id=allowed_user_id)
            dataset_info = dict(await analyze_dataset_async(resolved_dataset_path))
            file_name = display_file_name or Path(resolved_dataset_path).name

        column_names = dataset_info.get("column_names", [])
        if NotebookService._summary_looks_unsplit(dataset_info) and column_names:
            raw_header = column_names[0]
            for delim in (";", "\t", "|"):
                if delim in raw_header:
                    split_cols = [p.strip() for p in raw_header.split(delim) if p.strip()]
                    if len(split_cols) > 1:
                        dataset_info["column_names"] = split_cols
                        dataset_info["columns"] = len(split_cols)
                        dataset_info["delimiter"] = delim
                        column_names = split_cols
                        break

        if target_column:
            unsplit_target = _extract_target_from_unsplit(target_column)
            if unsplit_target and unsplit_target in column_names:
                target_column = unsplit_target
            if column_names and target_column not in column_names:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Target column '{target_column}' not found in dataset columns",
                )
            effective_target = target_column
        else:
            suggested = dataset_info.get("suggested_target_column")
            if suggested:
                suggested = _extract_target_from_unsplit(suggested) or suggested
            effective_target = (
                suggested
                if (suggested and suggested in column_names)
                else (column_names[-1] if column_names else None)
            )

        if problem_type_override:
            dataset_info["problem_type"] = problem_type_override
        problem_type = dataset_info.get("problem_type", "classification")
        domain = dataset_info.get("domain", "tabular")

        sections_cache_key = _notebook_content_cache_key(
            file_name=file_name,
            column_names=column_names,
            target_column=effective_target,
            problem_type=problem_type,
            instructions=instructions,
            domain=domain,
            modality=str(dataset_info.get("modality") or "tabular"),
        )
        # Skip the shared sections cache when iterating on a previous version so the model can actually improve it.
        if not previous_version_context:
            cached_sections = await cache_get_json(sections_cache_key)
            if isinstance(cached_sections, dict) and cached_sections:
                logger.info(f"Notebook generation cache hit for {file_name} (target={effective_target})")
                notebook_node = NotebookService._build_notebook_cells(
                    file_name, cached_sections, problem_type, domain
                )
                return notebook_node, effective_target, problem_type

        rag_context = await asyncio.to_thread(retrieve_ml_context, dataset_info)
        prompt = build_notebook_prompt(
            rag_context,
            dataset_info,
            file_name,
            target_column=effective_target,
            instructions=instructions,
            previous_version_context=previous_version_context,
        )

        fallback_sections = NotebookService._build_fallback_sections(
            file_name,
            dataset_info,
            target_column=effective_target,
        )
        expected_keys = [s["key"] for s in get_notebook_sections(problem_type, domain)]

        used_fallback = False
        try:
            response, usage = await IFlowClient.generate_with_usage_async(
                prompt,
                system_prompt=(
                    "You are a principal ML & PyTorch engineer writing a REAL, EXECUTABLE Kaggle-style Jupyter notebook. "
                    "Return ONLY valid JSON mapping every requested section key to Python code strings that EXECUTE "
                    "top-to-bottom as one cohesive pipeline with shared variable names (do NOT write disconnected `def`-only "
                    "helper functions that are never called, NEVER leave `pass` stubs, NEVER hardcode `.to('cuda')`, "
                    "NEVER use `A.RandomErasing` or `model.features` on `timm` models). "
                    "Every cell must print real outputs, run actual training/evaluation, and plot real charts. "
                    "Keep code concise and high-signal (no huge comment essays) so the full JSON fits comfortably without truncation."
                ),
                temperature=0.0,
                max_tokens=12288,
                json_mode=True,
                timeout=110.0,
                max_retries=1,
            )
            if usage_tokens_out is not None:
                total = int((usage or {}).get("total_tokens") or 0)
                if total <= 0:
                    total = count_tokens(prompt) + count_tokens(response)
                usage_tokens_out["total_tokens"] = total
            parsed_sections = _sanitize_llm_notebook_sections(
                _parse_llm_sections(response),
                effective_target=effective_target,
            )
            from services.notebook_fallbacks import validate_and_repair_sections

            sections, quality_report = validate_and_repair_sections(parsed_sections, expected_keys, fallback_sections)
            if quality_report_out is not None:
                quality_report_out.update(quality_report)
            if quality_report.get("generation_source") != "llm":
                logger.info(
                    "Notebook quality gate (%s, score=%.1f) repaired %s for %s: %s",
                    quality_report.get("generation_source"),
                    quality_report.get("quality_score", 0.0),
                    quality_report.get("repaired_sections"),
                    file_name,
                    quality_report.get("quality_issues", [])[:4],
                )
        except Exception as exc:
            used_fallback = True
            logger.warning(f"Falling back to verified production notebook template: {exc}")
            sections = fallback_sections
            if quality_report_out is not None:
                quality_report_out.update(
                    {
                        "generation_source": "verified_template",
                        "quality_score": 10.0,
                        "repaired_sections": list(expected_keys),
                        "quality_issues": [f"llm_error: {type(exc).__name__}"],
                    }
                )

        if not used_fallback and sections and not previous_version_context:
            await cache_set_json(sections_cache_key, sections, ttl_seconds=1800)

        notebook_node = NotebookService._build_notebook_cells(file_name, sections, problem_type, domain)
        return notebook_node, effective_target, problem_type

    @staticmethod
    def _coerce_section_code(value: object) -> str:
        if value is None:
            return ""
        if isinstance(value, str):
            return value
        if isinstance(value, list):
            return "\n".join(str(item) for item in value)
        return str(value)

    @staticmethod
    def _build_notebook_cells(file_name: str, sections: dict, problem_type: str, domain: str) -> nbformat.NotebookNode:
        notebook = nbformat.v4.new_notebook()
        sections_template = get_notebook_sections(problem_type, domain)
        readable_problem = problem_type.replace("_", " ").title()
        readable_domain = domain.replace("_", " ").title()

        intro_md = (
            f"# Omnix AI Generated Notebook\n\n"
            f"- **Dataset:** `{file_name}`\n"
            f"- **Task:** {readable_problem} ({readable_domain})\n"
            f"- **Workflow:** Run cells top-to-bottom. Each section explains *what* the code does and *why* it matters."
        )
        cells = [nbformat.v4.new_markdown_cell(intro_md)]

        for section in sections_template:
            desc = get_section_description(section["key"], domain=domain, problem_type=problem_type)
            heading_md = f"## {section['title']}\n\n{desc}" if desc else f"## {section['title']}"
            cells.append(nbformat.v4.new_markdown_cell(heading_md))
            cells.append(nbformat.v4.new_code_cell(NotebookService._coerce_section_code(sections.get(section["key"], ""))))

        notebook["cells"] = cells
        return notebook

    @staticmethod
    def _build_fallback_sections(
        file_name: str,
        dataset_info: dict,
        target_column: str | None = None,
    ) -> dict[str, str]:
        extension = Path(file_name).suffix.lower()
        from constants import resolve_modality_for_extension
        from services.notebook_fallbacks import (
            build_audio_fallback_sections,
            build_cv_fallback_sections,
            build_dl_fallback_sections,
            build_tabular_classification_fallback_sections,
            build_tabular_regression_fallback_sections,
            build_video_fallback_sections,
        )

        modality = str(dataset_info.get("modality") or resolve_modality_for_extension(extension)).lower()
        domain = str(dataset_info.get("domain") or "").lower()
        problem_type = str(dataset_info.get("problem_type") or "").lower()

        if modality == "image" or domain == "computer_vision" or problem_type == "computer_vision":
            return build_cv_fallback_sections(file_name, dataset_info)
        if modality == "audio" or domain == "audio" or problem_type == "audio":
            return build_audio_fallback_sections(file_name, dataset_info)
        if modality == "video" or domain == "video" or problem_type == "video":
            return build_video_fallback_sections(file_name, dataset_info)
        if (
            domain == "deep_learning"
            or problem_type == "deep_learning"
            or (modality == "array" and problem_type not in {"classification", "regression", "clustering", "time_series_forecasting"})
        ):
            return build_dl_fallback_sections(file_name, dataset_info)
        if domain == "tabular" and problem_type == "classification":
            return build_tabular_classification_fallback_sections(file_name, dataset_info, target_column=target_column)
        if domain == "tabular" and problem_type == "regression":
            return build_tabular_regression_fallback_sections(file_name, dataset_info, target_column=target_column)

        resolved_target = target_column or (
            dataset_info["column_names"][-1] if dataset_info.get("column_names") else None
        )
        if extension == ".parquet":
            reader = "pd.read_parquet"
            read_call = f"pd.read_parquet({file_name!r})"
        else:
            reader = "pd.read_csv" if extension == ".csv" else "pd.read_excel"
            delimiter = dataset_info.get("delimiter")
            read_call = (
                f"{reader}(dataset_path, sep={delimiter!r})"
                if extension == ".csv" and isinstance(delimiter, str) and delimiter != ","
                else f"{reader}(dataset_path)"
            )

        numeric_columns = [
            column
            for column, dtype in dataset_info.get("column_types", {}).items()
            if any(token in dtype.lower() for token in ("int", "float"))
        ]
        feature_columns = [column for column in dataset_info.get("column_names", []) if column != resolved_target]
        safe_feature_columns = repr(feature_columns)
        safe_numeric_columns = repr(numeric_columns)
        safe_target = repr(resolved_target) if resolved_target else "None"

        return {
            "imports": "\n".join(
                [
                    "# Data manipulation and file path handling",
                    "import pandas as pd",
                    "from pathlib import Path",
                    "",
                    "# Train/test splitting and leak-free preprocessing pipeline",
                    "from sklearn.model_selection import train_test_split",
                    "from sklearn.compose import ColumnTransformer",
                    "from sklearn.impute import SimpleImputer",
                    "from sklearn.pipeline import Pipeline",
                    "from sklearn.preprocessing import OneHotEncoder",
                    "",
                    "# Baseline tree-based ensemble models and evaluation metrics",
                    "from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor",
                    "from sklearn.metrics import classification_report, mean_squared_error",
                ]
            ),
            "data_loading": "\n".join(
                [
                    "# Load the dataset using the detected file format and delimiter",
                    f'dataset_path = Path(r"{file_name}")',
                    f"df = {read_call}",
                    "",
                    "# Preview the first 5 rows to verify columns parsed properly",
                    "df.head()",
                ]
            ),
            "eda": "\n".join(
                [
                    "# Inspect dataset dimensions and column data types",
                    "print('Shape (rows, cols):', df.shape)",
                    "print('\\nData types:')",
                    "print(df.dtypes)",
                    "",
                    "# Check missing values per column and summarize distributions",
                    "print('\\nMissing values:')",
                    "print(df.isnull().sum()[df.isnull().sum() > 0])",
                    "df.describe(include='all').transpose()",
                ]
            ),
            "preprocessing": "\n".join(
                [
                    "# Define target variable (y) and input feature columns (X)",
                    f"target_column = {safe_target}",
                    "if target_column is None:",
                    "    raise ValueError('Target column could not be inferred from the dataset')",
                    f"feature_columns = {safe_feature_columns}",
                    "X = df[feature_columns].copy()",
                    "y = df[target_column].copy()",
                    "",
                    "# Separate numeric and categorical features for tailored preprocessing",
                    f"numeric_features = [col for col in {safe_numeric_columns} if col in X.columns]",
                    "categorical_features = [col for col in X.columns if col not in numeric_features]",
                    "",
                    "# Impute missing numeric values with median (robust to outliers)",
                    "# and categorical values with mode, then one-hot encode unseen-safe categories",
                    "preprocessor = ColumnTransformer(",
                    "    transformers=[",
                    "        ('num', Pipeline([('imputer', SimpleImputer(strategy='median'))]), numeric_features),",
                    "        (",
                    "            'cat',",
                    "            Pipeline([",
                    "                ('imputer', SimpleImputer(strategy='most_frequent')),",
                    "                ('encoder', OneHotEncoder(handle_unknown='ignore')),",
                    "            ]),",
                    "            categorical_features,",
                    "        ),",
                    "    ]",
                    ")",
                ]
            ),
            "feature_engineering": (
                "# Add domain-specific feature engineering here (e.g., ratios, date parts, or dropping ID columns).\n"
                "# Example: X = X.drop(columns=['id'], errors='ignore')"
            ),
            "train_test_split": "\n".join(
                [
                    "# Hold out 20% of data for unbiased evaluation (fixed seed for reproducibility)",
                    "X_train, X_test, y_train, y_test = train_test_split(",
                    "    X, y, test_size=0.2, random_state=42",
                    ")",
                    "print(f'Train rows: {len(X_train):,} | Test rows: {len(X_test):,}')",
                ]
            ),
            "model_training": "\n".join(
                [
                    "# Bundle preprocessing and model into one Pipeline to prevent data leakage",
                    f"problem_type = {repr(dataset_info.get('problem_type', 'classification'))}",
                    "if problem_type == 'classification':",
                    "    model = Pipeline([",
                    "        ('preprocessor', preprocessor),",
                    "        ('model', RandomForestClassifier(random_state=42)),",
                    "    ])",
                    "else:",
                    "    model = Pipeline([",
                    "        ('preprocessor', preprocessor),",
                    "        ('model', RandomForestRegressor(random_state=42)),",
                    "    ])",
                    "",
                    "# Fit on training data only, then generate holdout predictions",
                    "model.fit(X_train, y_train)",
                    "predictions = model.predict(X_test)",
                ]
            ),
            "evaluation": "\n".join(
                [
                    "# Report holdout metrics tailored to the ML task",
                    "if problem_type == 'classification':",
                    "    print(classification_report(y_test, predictions))",
                    "else:",
                    "    rmse = mean_squared_error(y_test, predictions) ** 0.5",
                    "    print(f'Holdout RMSE: {rmse:.4f}')",
                ]
            ),
            "visualization": "\n".join(
                [
                    "# Compare actual vs. predicted values side by side on the first 10 test rows",
                    "preview = pd.DataFrame({'actual': y_test}).reset_index(drop=True)",
                    "preview['predicted'] = predictions",
                    "preview.head(10)",
                ]
            ),
        }
