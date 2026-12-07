import logging
import os
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status

from config import get_settings
from constants import DATASETS_DIRNAME

settings = get_settings()
logger = logging.getLogger(__name__)

UPLOAD_CHUNK_SIZE = 1024 * 1024  # 1 MiB


def ensure_directory(path: str) -> None:
    os.makedirs(path, exist_ok=True)


def build_dataset_directory(user_id: str, project_slug: str) -> str:
    return os.path.join(str(settings.storage_root), DATASETS_DIRNAME, user_id, project_slug)


def build_notebook_path(user_id: str, project_slug: str, filename: str) -> str:
    return os.path.join(build_dataset_directory(user_id, project_slug), filename)


async def save_upload_file(upload_file: UploadFile, destination_dir: str) -> tuple[str, int]:
    """Stream an UploadFile to disk in chunks without buffering the entire file in RAM."""
    ensure_directory(destination_dir)
    safe_name = f"{uuid4()}_{Path(upload_file.filename or 'dataset').name}"
    destination_path = os.path.join(destination_dir, safe_name)

    file_size = 0
    try:
        logger.info(f"Streaming upload file to: {destination_path}")
        with open(destination_path, "wb") as file_obj:
            while chunk := await upload_file.read(UPLOAD_CHUNK_SIZE):
                file_obj.write(chunk)
                file_size += len(chunk)

        logger.info(f"File saved successfully: {destination_path} ({file_size} bytes)")
        return destination_path, file_size
    except Exception as e:
        logger.error(f"Error saving upload file: {str(e)}", exc_info=True)
        if os.path.exists(destination_path):
            try:
                os.remove(destination_path)
            except OSError:
                pass
        raise


def write_text_file(destination_dir: str, filename: str, content: str) -> str:
    ensure_directory(destination_dir)
    destination_path = os.path.join(destination_dir, filename)
    with open(destination_path, "w", encoding="utf-8") as file_obj:
        file_obj.write(content)
    return destination_path


def build_public_storage_path(kind: str, user_id: str, project_slug: str, filename: str) -> str:
    prefix = settings.data_storage_url_prefix.rstrip("/")
    return (
        f"{prefix}/{kind}/{user_id}/{project_slug}/{filename}"
        if prefix
        else f"/{kind}/{user_id}/{project_slug}/{filename}"
    )


def resolve_storage_path(path: str, allowed_user_id: str | None = None) -> str:
    """Resolve a storage path strictly inside settings.storage_root (prevents path traversal)."""
    storage_root = settings.storage_root.resolve()
    normalized = path.replace("\\", "/")

    prefix = settings.data_storage_url_prefix.rstrip("/")
    if prefix and normalized.startswith(prefix):
        normalized = normalized[len(prefix):]

    relative = normalized.lstrip("/")
    candidate = Path(normalized)
    if candidate.is_absolute():
        resolved = candidate.resolve()
        # Allow absolute path only if it already resides inside storage_root
        try:
            resolved.relative_to(storage_root)
            return str(resolved)
        except ValueError:
            # Strip leading slash and treat as relative storage key (e.g. /datasets/...)
            resolved = (storage_root / relative).resolve()
    else:
        resolved = (storage_root / relative).resolve()

    try:
        resolved.relative_to(storage_root)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied for requested path",
        ) from exc

    if allowed_user_id is not None:
        user_root = (storage_root / DATASETS_DIRNAME / allowed_user_id).resolve()
        try:
            resolved.relative_to(user_root)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied for requested path",
            ) from exc

    return str(resolved)
