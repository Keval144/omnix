import asyncio
from collections.abc import Iterator
from contextlib import contextmanager
import logging
import os
from pathlib import Path
import tempfile
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status

from config import get_settings
from constants import DATASETS_DIRNAME, MAX_UPLOAD_SIZE_BYTES, PRESIGNED_URL_EXPIRY_SECONDS

logger = logging.getLogger(__name__)

UPLOAD_CHUNK_SIZE = 1024 * 1024  # 1 MiB
S3_PATH_PREFIX = "s3://"
ORIGINAL_BACKUP_SUFFIX = ".omnix_orig"

_s3_client = None
_s3_client_signature: tuple[str | None, str | None, str | None, str] | None = None


def ensure_directory(path: str) -> None:
    os.makedirs(path, exist_ok=True)


def build_dataset_directory(user_id: str, project_slug: str) -> str:
    settings = get_settings()
    return os.path.join(str(settings.storage_root), DATASETS_DIRNAME, user_id, project_slug)


def build_notebook_path(user_id: str, project_slug: str, filename: str) -> str:
    return os.path.join(build_dataset_directory(user_id, project_slug), filename)


def is_s3_path(path: str | None) -> bool:
    return bool(path and path.startswith(S3_PATH_PREFIX))


def is_s3_configured() -> bool:
    return get_settings().is_s3_configured


def extract_s3_key(path_or_key: str) -> str:
    key = path_or_key[len(S3_PATH_PREFIX) :] if is_s3_path(path_or_key) else path_or_key
    return key.lstrip("/")


def build_storage_key(kind: str, user_id: str, project_slug: str, filename: str) -> str:
    safe_name = Path(filename).name or "file"
    return f"{kind.strip('/')}/{user_id}/{project_slug}/{safe_name}"


def build_s3_uri(key: str) -> str:
    return f"{S3_PATH_PREFIX}{extract_s3_key(key)}"


def _sanitize_download_filename(filename: str) -> str:
    name = Path(filename).name or "download"
    return name.replace('"', "").replace("\r", "").replace("\n", "")


def get_s3_client():
    """Return a cached boto3 S3 client configured for Tigris / S3-compatible storage."""
    global _s3_client, _s3_client_signature
    settings = get_settings()
    if not settings.is_s3_configured:
        raise RuntimeError("S3 storage is not configured")

    sig = (
        settings.s3_endpoint_url,
        settings.s3_access_key_id,
        settings.s3_secret_access_key,
        settings.s3_region,
    )
    if _s3_client is None or _s3_client_signature != sig:
        import boto3
        from botocore.config import Config

        _s3_client = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint_url or None,
            aws_access_key_id=settings.s3_access_key_id,
            aws_secret_access_key=settings.s3_secret_access_key,
            region_name=settings.s3_region or "auto",
            config=Config(signature_version="s3v4", max_pool_connections=25),
        )
        _s3_client_signature = sig
    return _s3_client


def reset_s3_client() -> None:
    global _s3_client, _s3_client_signature
    _s3_client = None
    _s3_client_signature = None


def create_presigned_upload_url(
    key: str,
    content_type: str = "application/octet-stream",
    expires_in: int = PRESIGNED_URL_EXPIRY_SECONDS,
) -> str:
    settings = get_settings()
    client = get_s3_client()
    return client.generate_presigned_url(
        "put_object",
        Params={
            "Bucket": settings.s3_bucket_name,
            "Key": extract_s3_key(key),
            "ContentType": content_type,
        },
        ExpiresIn=expires_in,
    )


def create_presigned_download_url(
    path_or_key: str,
    filename: str,
    content_type: str | None = None,
    expires_in: int = PRESIGNED_URL_EXPIRY_SECONDS,
) -> str:
    settings = get_settings()
    client = get_s3_client()
    safe_name = _sanitize_download_filename(filename)
    params: dict[str, str] = {
        "Bucket": settings.s3_bucket_name or "",
        "Key": extract_s3_key(path_or_key),
        "ResponseContentDisposition": f'attachment; filename="{safe_name}"',
    }
    if content_type:
        params["ResponseContentType"] = content_type
    return client.generate_presigned_url(
        "get_object",
        Params=params,
        ExpiresIn=expires_in,
    )


def put_bytes_to_s3(
    key: str,
    data: bytes,
    content_type: str = "application/octet-stream",
) -> str:
    settings = get_settings()
    client = get_s3_client()
    clean_key = extract_s3_key(key)
    client.put_object(
        Bucket=settings.s3_bucket_name,
        Key=clean_key,
        Body=data,
        ContentType=content_type,
    )
    return build_s3_uri(clean_key)


def stream_file_to_s3(
    local_path: str,
    key: str,
    content_type: str = "application/octet-stream",
) -> str:
    settings = get_settings()
    client = get_s3_client()
    clean_key = extract_s3_key(key)
    client.upload_file(
        local_path,
        settings.s3_bucket_name,
        clean_key,
        ExtraArgs={"ContentType": content_type},
    )
    return build_s3_uri(clean_key)


def s3_object_exists(path_or_key: str) -> bool:
    settings = get_settings()
    client = get_s3_client()
    try:
        client.head_object(Bucket=settings.s3_bucket_name, Key=extract_s3_key(path_or_key))
        return True
    except Exception:
        return False


def stream_s3_object(path_or_key: str, chunk_size: int = UPLOAD_CHUNK_SIZE) -> Iterator[bytes]:
    settings = get_settings()
    client = get_s3_client()
    response = client.get_object(
        Bucket=settings.s3_bucket_name,
        Key=extract_s3_key(path_or_key),
    )
    body = response["Body"]
    try:
        while True:
            chunk = body.read(chunk_size)
            if not chunk:
                break
            yield chunk
    finally:
        body.close()


@contextmanager
def download_s3_to_tempfile(path_or_key: str, suffix: str = "") -> Iterator[str]:
    """Stream an S3 object to a temporary file and always delete it on exit."""
    temp_fd, temp_path = tempfile.mkstemp(prefix="omnix_s3_", suffix=suffix)
    try:
        with os.fdopen(temp_fd, "wb") as file_obj:
            for chunk in stream_s3_object(path_or_key):
                file_obj.write(chunk)
        yield temp_path
    finally:
        if os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except OSError as exc:
                logger.warning(f"Failed to remove temporary file {temp_path}: {exc}")


def copy_s3_object(source_path_or_key: str, dest_path_or_key: str) -> str:
    settings = get_settings()
    client = get_s3_client()
    src_key = extract_s3_key(source_path_or_key)
    dst_key = extract_s3_key(dest_path_or_key)
    client.copy_object(
        Bucket=settings.s3_bucket_name,
        CopySource={"Bucket": settings.s3_bucket_name, "Key": src_key},
        Key=dst_key,
    )
    return build_s3_uri(dst_key)


def delete_s3_object(path_or_key: str) -> None:
    if not is_s3_configured():
        return
    settings = get_settings()
    try:
        client = get_s3_client()
        client.delete_object(
            Bucket=settings.s3_bucket_name,
            Key=extract_s3_key(path_or_key),
        )
    except Exception as exc:
        logger.warning(f"Failed to delete S3 object {path_or_key}: {exc}")


def delete_storage_object(path_or_key: str | None, allowed_user_id: str | None = None) -> None:
    """Best-effort delete for either an S3 URI or a local storage path."""
    if not path_or_key:
        return
    if is_s3_path(path_or_key):
        delete_s3_object(path_or_key)
        if not path_or_key.endswith(ORIGINAL_BACKUP_SUFFIX):
            delete_s3_object(f"{path_or_key}{ORIGINAL_BACKUP_SUFFIX}")
        return
    try:
        resolved = resolve_storage_path(path_or_key, allowed_user_id=allowed_user_id)
    except HTTPException:
        return
    if os.path.exists(resolved):
        try:
            os.remove(resolved)
        except OSError as exc:
            logger.warning(f"Failed to remove local storage file {resolved}: {exc}")
    for suffix in (".omnix_cache.csv", ".omnix_cache.parquet", ORIGINAL_BACKUP_SUFFIX):
        extra = f"{resolved}{suffix}"
        if os.path.exists(extra):
            try:
                os.remove(extra)
            except OSError as exc:
                logger.warning(f"Failed to remove storage sidecar {extra}: {exc}")


async def create_presigned_upload_url_async(
    key: str,
    content_type: str = "application/octet-stream",
    expires_in: int = PRESIGNED_URL_EXPIRY_SECONDS,
) -> str:
    return await asyncio.to_thread(create_presigned_upload_url, key, content_type, expires_in)


async def create_presigned_download_url_async(
    path_or_key: str,
    filename: str,
    content_type: str | None = None,
    expires_in: int = PRESIGNED_URL_EXPIRY_SECONDS,
) -> str:
    return await asyncio.to_thread(
        create_presigned_download_url, path_or_key, filename, content_type, expires_in
    )


async def put_bytes_to_s3_async(
    key: str,
    data: bytes,
    content_type: str = "application/octet-stream",
) -> str:
    return await asyncio.to_thread(put_bytes_to_s3, key, data, content_type)


async def stream_file_to_s3_async(
    local_path: str,
    key: str,
    content_type: str = "application/octet-stream",
) -> str:
    return await asyncio.to_thread(stream_file_to_s3, local_path, key, content_type)


async def s3_object_exists_async(path_or_key: str) -> bool:
    return await asyncio.to_thread(s3_object_exists, path_or_key)


async def copy_s3_object_async(source_path_or_key: str, dest_path_or_key: str) -> str:
    return await asyncio.to_thread(copy_s3_object, source_path_or_key, dest_path_or_key)


async def delete_storage_object_async(
    path_or_key: str | None, allowed_user_id: str | None = None
) -> None:
    await asyncio.to_thread(delete_storage_object, path_or_key, allowed_user_id)


async def _stream_upload_to_path(
    upload_file: UploadFile, destination_path: str, max_bytes: int | None = None
) -> int:
    limit = MAX_UPLOAD_SIZE_BYTES if max_bytes is None else max_bytes
    file_size = 0
    file_obj = await asyncio.to_thread(open, destination_path, "wb")
    try:
        while chunk := await upload_file.read(UPLOAD_CHUNK_SIZE):
            file_size += len(chunk)
            if limit > 0 and file_size > limit:
                raise HTTPException(
                    status_code=413,
                    detail=f"File exceeds maximum allowed size of {limit} bytes",
                )
            await asyncio.to_thread(file_obj.write, chunk)
        return file_size
    except Exception:
        await asyncio.to_thread(file_obj.close)
        if os.path.exists(destination_path):
            try:
                await asyncio.to_thread(os.remove, destination_path)
            except OSError:
                pass
        raise
    else:
        await asyncio.to_thread(file_obj.close)


async def save_upload_file(
    upload_file: UploadFile,
    destination_dir: str,
    max_bytes: int | None = None,
) -> tuple[str, int]:
    """Stream an UploadFile to disk in bounded chunks without buffering the entire file in RAM."""
    ensure_directory(destination_dir)
    safe_name = f"{uuid4()}_{Path(upload_file.filename or 'dataset').name}"
    destination_path = os.path.join(destination_dir, safe_name)

    logger.info(f"Streaming upload file to: {destination_path}")
    file_size = await _stream_upload_to_path(upload_file, destination_path, max_bytes=max_bytes)
    logger.info(f"File saved successfully: {destination_path} ({file_size} bytes)")
    return destination_path, file_size


async def save_upload_to_tempfile(
    upload_file: UploadFile,
    suffix: str = "",
    max_bytes: int | None = None,
) -> tuple[str, int]:
    """Stream an UploadFile to an ephemeral temp file with strict size enforcement."""
    temp_fd, temp_path = tempfile.mkstemp(prefix="omnix_upload_", suffix=suffix)
    os.close(temp_fd)
    file_size = await _stream_upload_to_path(upload_file, temp_path, max_bytes=max_bytes)
    return temp_path, file_size


def write_text_file(destination_dir: str, filename: str, content: str) -> str:
    ensure_directory(destination_dir)
    destination_path = os.path.join(destination_dir, filename)
    with open(destination_path, "w", encoding="utf-8") as file_obj:
        file_obj.write(content)
    return destination_path


def build_public_storage_path(kind: str, user_id: str, project_slug: str, filename: str) -> str:
    return f"/{kind}/{user_id}/{project_slug}/{filename}"


def resolve_storage_path(path: str, allowed_user_id: str | None = None) -> str:
    """Resolve a storage path strictly inside settings.storage_root (prevents path traversal)."""
    settings = get_settings()
    storage_root = settings.storage_root.resolve()
    normalized = path.replace("\\", "/")

    relative = normalized.lstrip("/")
    candidate = Path(normalized)
    if candidate.is_absolute():
        resolved = candidate.resolve()
        try:
            resolved.relative_to(storage_root)
            return str(resolved)
        except ValueError:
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
