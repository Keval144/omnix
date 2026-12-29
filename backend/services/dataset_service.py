import asyncio
import hashlib
import json
import logging
import os
from pathlib import Path
import shutil
from uuid import UUID, uuid4

from fastapi import BackgroundTasks, HTTPException, UploadFile, status
from sqlalchemy import case, select
from sqlalchemy.ext.asyncio import AsyncSession

from config import get_settings
from constants import (
    MAX_UPLOAD_SIZE_BYTES,
    PRESIGNED_URL_EXPIRY_SECONDS,
    SUPPORTED_DATASET_EXTENSIONS,
    get_max_upload_bytes_for_extension,
    resolve_modality_for_extension,
)
from models.dataset import Dataset, DatasetStatus
from models.project import Project
from models.token import TokenRequestType
from schemas.dataset_schema import DatasetPresignResponse
from services.dataset_analyzer import (
    analyze_dataset_async,
    edit_dataset_file_async,
    invalidate_excel_sidecar,
    read_dataset_rows_async,
    summary_looks_unsplit,
)
from services.eda_service import compute_dataset_eda_async
from services.project_service import ProjectService
from services.sample_datasets import get_sample_dataset
from services.token_service import TokenService
from utils.chat_cache import (
    get_cached_dataset_assets,
    get_cached_dataset_cleaning_audit,
    get_cached_dataset_eda,
    get_cached_dataset_rows,
    get_cached_dataset_summary,
    invalidate_dataset_cache,
    invalidate_user_projects_cache,
    run_singleflight,
    set_cached_dataset_assets,
    set_cached_dataset_cleaning_audit,
    set_cached_dataset_eda,
    set_cached_dataset_rows,
    set_cached_dataset_summary,
)
from utils.storage import (
    ORIGINAL_BACKUP_SUFFIX,
    build_dataset_directory,
    build_public_storage_path,
    build_s3_uri,
    build_storage_key,
    copy_s3_object_async,
    create_presigned_download_url_async,
    create_presigned_upload_url_async,
    delete_storage_object_async,
    download_s3_to_tempfile,
    ensure_directory,
    extract_s3_key,
    is_s3_configured,
    is_s3_path,
    put_bytes_to_s3_async,
    resolve_storage_path,
    s3_object_exists_async,
    save_upload_file,
    save_upload_to_tempfile,
    stream_file_to_s3_async,
)

logger = logging.getLogger(__name__)

_DATASET_CONTENT_TYPES = {
    ".csv": "text/csv",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".parquet": "application/octet-stream",
    ".jsonl": "application/x-ndjson",
    ".npy": "application/octet-stream",
    ".npz": "application/zip",
    ".h5": "application/x-hdf5",
    ".zip": "application/zip",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".wav": "audio/wav",
    ".flac": "audio/flac",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".m4a": "audio/mp4",
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
    ".mkv": "video/x-matroska",
}


_STATIC_SAMPLE_SUMMARIES: dict[str, tuple[float, dict]] = {}


def _get_cached_sample_summary_sync(sample_id: str, file_path: Path) -> dict:
    from services.dataset_analyzer import analyze_dataset_file

    mtime = file_path.stat().st_mtime
    cached = _STATIC_SAMPLE_SUMMARIES.get(sample_id)
    if cached and cached[0] == mtime:
        return dict(cached[1])
    summary = analyze_dataset_file(str(file_path))
    _STATIC_SAMPLE_SUMMARIES[sample_id] = (mtime, dict(summary))
    return dict(summary)


def _resolve_dataset_content_type(filename: str, provided_content_type: str | None = None) -> str:
    if provided_content_type and provided_content_type.strip():
        return provided_content_type.strip()
    ext = Path(filename).suffix.lower()
    return _DATASET_CONTENT_TYPES.get(ext, "application/octet-stream")


async def analyze_dataset_background(
    dataset_id: UUID,
    analysis_path: str,
    cleanup_local_path: bool = False,
):
    from contextlib import ExitStack
    from db.session import SessionLocal

    async with SessionLocal() as session:
        local_cleanup_path: str | None = analysis_path if cleanup_local_path else None
        with ExitStack() as stack:
            try:
                logger.info(f"Starting parallel background analysis + EDA for dataset {dataset_id}")
                stmt = select(Dataset).where(Dataset.dataset_id == dataset_id)
                dataset = await session.scalar(stmt)
                display_name = dataset.file_name if dataset else Path(analysis_path).name
                ext = Path(display_name or analysis_path).suffix.lower()
                detected_modality = resolve_modality_for_extension(ext)

                # Download S3 objects ONCE and pre-build CSV/Parquet sidecars so summary,
                # EDA, and top-50 rows share a single parse instead of 3x duplicate I/O.
                local_path = analysis_path
                if is_s3_path(analysis_path):
                    suffix = ext or ".csv"
                    local_path = await asyncio.to_thread(
                        lambda: stack.enter_context(download_s3_to_tempfile(analysis_path, suffix=suffix))
                    )

                if detected_modality != "tabular":
                    from services.profilers import profile_complex_dataset

                    effective_modality, complex_summary, manifest_assets = await asyncio.to_thread(
                        profile_complex_dataset, local_path, display_name
                    )
                    manifest_uri: str | None = None
                    try:
                        manifest_bytes = json.dumps(
                            {"modality": effective_modality, "assets": manifest_assets},
                            ensure_ascii=False,
                        ).encode("utf-8")
                        manifest_filename = f"{dataset_id}_manifest.json"
                        if is_s3_configured() and is_s3_path(analysis_path):
                            base_key = extract_s3_key(analysis_path)
                            parent_key = str(Path(base_key).parent).replace("\\", "/")
                            manifest_key = f"{parent_key}/{manifest_filename}"
                            await put_bytes_to_s3_async(
                                manifest_key,
                                manifest_bytes,
                                content_type="application/json",
                            )
                            manifest_uri = build_s3_uri(manifest_key)
                        elif not is_s3_path(analysis_path):
                            manifest_dir = Path(analysis_path).parent
                            manifest_file = manifest_dir / manifest_filename
                            await asyncio.to_thread(manifest_file.write_bytes, manifest_bytes)
                            manifest_uri = str(manifest_file)
                    except Exception as manifest_exc:
                        logger.warning(f"Failed to persist manifest for dataset {dataset_id}: {manifest_exc}")

                    if dataset:
                        project_id = dataset.project_id
                        dataset.modality = effective_modality
                        dataset.asset_count = len(manifest_assets)
                        dataset.manifest_path = manifest_uri
                        dataset.summary = complex_summary
                        dataset.status = DatasetStatus.READY
                        await session.commit()
                        await invalidate_dataset_cache(project_id)
                        logger.info(
                            f"Complex dataset {dataset_id} profiled as {effective_modality} "
                            f"({len(manifest_assets)} assets)"
                        )
                    return

                def _profile_once(src_path: str):
                    import pandas as _pd
                    from services.dataset_analyzer import (
                        DatasetAnalyzer,
                        MAX_ANALYSIS_ROWS,
                        _count_csv_rows,
                        _detect_csv_delimiter,
                        get_fast_readable_path,
                        read_dataset_rows,
                    )
                    from services.duckdb_engine import ensure_parquet_sidecar
                    from services.eda_service import _compute_full_eda_from_df

                    fast_path = get_fast_readable_path(src_path)
                    suffix = Path(fast_path).suffix.lower()
                    delimiter: str | None = None
                    truncated = False
                    if suffix == ".csv":
                        delimiter = _detect_csv_delimiter(fast_path)
                        total_rows = _count_csv_rows(fast_path)
                        truncated = total_rows > MAX_ANALYSIS_ROWS
                        df_all = _pd.read_csv(
                            fast_path, sep=delimiter, nrows=MAX_ANALYSIS_ROWS, low_memory=False
                        )
                        # Pre-warm full untruncated Parquet sidecar for local persistent files
                        # so exact DuckDB chat queries and grid reads share one accurate cache.
                        if not cleanup_local_path and not is_s3_path(analysis_path):
                            ensure_parquet_sidecar(fast_path, delimiter=delimiter, max_rows=None)
                    else:
                        df_all = _pd.read_excel(fast_path, nrows=MAX_ANALYSIS_ROWS + 1)
                        total_rows = int(len(df_all))
                        truncated = total_rows > MAX_ANALYSIS_ROWS
                        if truncated:
                            df_all = df_all.iloc[:MAX_ANALYSIS_ROWS].copy()
                            total_rows = MAX_ANALYSIS_ROWS

                    missing_values = {str(k): int(v) for k, v in df_all.isnull().sum().to_dict().items()}
                    summary_out = DatasetAnalyzer._build_summary_from_dataframe(
                        df_all, total_rows, missing_values, detected_delimiter=delimiter
                    )
                    eda_out = _compute_full_eda_from_df(
                        df_all, delimiter=delimiter, truncated=truncated
                    )
                    rows_out = read_dataset_rows(src_path, page=1, page_size=50)
                    return summary_out, eda_out, rows_out

                summary, eda_result, rows_result = await asyncio.to_thread(_profile_once, local_path)

                if dataset:
                    project_id = dataset.project_id
                    dataset.summary = summary
                    dataset.status = DatasetStatus.READY
                    await session.commit()
                    await invalidate_dataset_cache(project_id)
                    if not isinstance(eda_result, Exception) and isinstance(eda_result, dict):
                        try:
                            warm_variant = hashlib.sha256(
                                f"{dataset.dataset_id}||0".encode("utf-8")
                            ).hexdigest()[:16]
                            warm_eda_payload = {
                                "dataset_id": str(dataset.dataset_id),
                                "project_id": str(dataset.project_id),
                                "file_name": dataset.file_name,
                                **eda_result,
                            }
                            await set_cached_dataset_eda(project_id, warm_eda_payload, variant=warm_variant)
                        except Exception:
                            pass
                    if not isinstance(rows_result, Exception) and isinstance(rows_result, dict):
                        try:
                            top50_descriptor = json.dumps(
                                {
                                    "dataset_id": str(dataset.dataset_id),
                                    "page": 1,
                                    "page_size": 50,
                                    "missing_only": False,
                                    "missing_column": "",
                                    "search": "",
                                    "search_mode": "contains",
                                    "column_filters": [],
                                    "sort_by": "",
                                    "sort_dir": "asc",
                                },
                                sort_keys=True,
                            )
                            top50_hash = hashlib.sha256(top50_descriptor.encode("utf-8")).hexdigest()[:24]
                            await set_cached_dataset_rows(
                                project_id,
                                top50_hash,
                                {
                                    "dataset_id": dataset.dataset_id,
                                    "project_id": dataset.project_id,
                                    "file_name": dataset.file_name,
                                    "file_type": dataset.file_type,
                                    **rows_result,
                                },
                            )
                        except Exception:
                            pass
                    logger.info(f"Dataset {dataset_id} analysis + EDA + top-50 rows cache warm-up completed")
            except Exception as e:
                logger.error(f"Background analysis failed for dataset {dataset_id}: {e}")
                try:
                    stmt = select(Dataset).where(Dataset.dataset_id == dataset_id)
                    dataset = await session.scalar(stmt)
                    if dataset:
                        dataset.status = DatasetStatus.FAILED
                        await session.commit()
                except Exception:
                    pass
            finally:
                if local_cleanup_path and os.path.exists(local_cleanup_path):
                    try:
                        os.remove(local_cleanup_path)
                    except OSError as exc:
                        logger.warning(f"Failed to remove temp upload {local_cleanup_path}: {exc}")


class DatasetService:
    def __init__(self, session: AsyncSession):
        self.session = session
        self.project_service = ProjectService(session)

    def _validate_file_metadata(
        self,
        filename: str,
        file_size: int | None = None,
        *,
        allow_complex_limit: bool = False,
    ) -> str:
        extension = Path(filename or "").suffix.lower()
        if extension not in SUPPORTED_DATASET_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported file type. Supported types: {', '.join(sorted(SUPPORTED_DATASET_EXTENSIONS))}",
            )

        max_bytes = (
            get_max_upload_bytes_for_extension(extension)
            if allow_complex_limit
            else MAX_UPLOAD_SIZE_BYTES
        )
        if file_size is not None and max_bytes > 0 and file_size > max_bytes:
            mb = round(max_bytes / (1024 * 1024))
            raise HTTPException(
                status_code=413,
                detail=f"File exceeds maximum allowed size of {mb} MiB",
            )
        return extension

    async def presign_upload(
        self,
        project_id: UUID,
        user_id: str,
        file_name: str,
        file_size: int,
        content_type: str | None = None,
    ) -> DatasetPresignResponse:
        project = await self.project_service.get_project_for_user(project_id, user_id)
        if not project:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        extension = self._validate_file_metadata(file_name, file_size, allow_complex_limit=True)
        modality = resolve_modality_for_extension(extension)
        max_bytes = get_max_upload_bytes_for_extension(extension)

        if not is_s3_configured():
            if file_size > MAX_UPLOAD_SIZE_BYTES:
                raise HTTPException(
                    status_code=413,
                    detail="Files larger than 50 MiB require direct S3 object storage to be configured.",
                )
            return DatasetPresignResponse(
                use_direct_upload=False,
                modality=modality,
                max_upload_bytes=max_bytes,
            )

        safe_name = f"{uuid4()}_{Path(file_name).name}"
        datasets_prefix = get_settings().datasets_prefix
        storage_key = build_storage_key(datasets_prefix, user_id, project.project_slug, safe_name)
        resolved_type = _resolve_dataset_content_type(file_name, content_type)
        upload_url = await create_presigned_upload_url_async(
            storage_key,
            content_type=resolved_type,
            expires_in=PRESIGNED_URL_EXPIRY_SECONDS,
        )
        return DatasetPresignResponse(
            use_direct_upload=True,
            upload_url=upload_url,
            storage_key=storage_key,
            content_type=resolved_type,
            expires_in=PRESIGNED_URL_EXPIRY_SECONDS,
            modality=modality,
            max_upload_bytes=max_bytes,
        )

    async def confirm_direct_upload(
        self,
        project_id: UUID,
        user_id: str,
        storage_key: str,
        file_name: str,
        file_size: int,
        background_tasks: BackgroundTasks | None = None,
    ) -> Dataset:
        if not is_s3_configured():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Direct S3 upload is not enabled",
            )

        project = await self.project_service.get_project_for_user(project_id, user_id)
        if not project:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        extension = self._validate_file_metadata(file_name, file_size, allow_complex_limit=True)
        modality = resolve_modality_for_extension(extension)
        clean_key = extract_s3_key(storage_key)
        expected_prefix = f"{get_settings().datasets_prefix}/{user_id}/{project.project_slug}/"
        if not clean_key.startswith(expected_prefix):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid storage key for project",
            )

        if not await s3_object_exists_async(clean_key):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded dataset object was not found in storage",
            )

        s3_uri = build_s3_uri(clean_key)
        previous_dataset_path = project.dataset_path

        try:
            dataset = Dataset(
                project_id=project.project_id,
                file_name=Path(file_name).name,
                file_path=s3_uri,
                file_size=file_size,
                file_type=extension.lstrip("."),
                modality=modality,
                status=DatasetStatus.PROCESSING,
            )
            self.session.add(dataset)
            project.dataset_path = s3_uri
            project.dataset_file_name = dataset.file_name
            await self.session.commit()
            await self.session.refresh(dataset)
        except Exception as exc:
            logger.error(f"Failed to register uploaded dataset for project {project_id}: {exc}", exc_info=True)
            await self.session.rollback()
            await delete_storage_object_async(s3_uri)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to register uploaded dataset. Please try again.",
            ) from exc

        if previous_dataset_path and previous_dataset_path != s3_uri:
            await delete_storage_object_async(previous_dataset_path, allowed_user_id=user_id)

        await invalidate_dataset_cache(project.project_id)
        await invalidate_user_projects_cache(user_id)

        if background_tasks:
            background_tasks.add_task(analyze_dataset_background, dataset.dataset_id, s3_uri, False)
        else:
            summary = await analyze_dataset_async(s3_uri)
            dataset.summary = summary
            dataset.status = DatasetStatus.READY
            await self.session.commit()

        return dataset

    async def upload_dataset(
        self,
        project_id: UUID,
        user_id: str,
        upload_file: UploadFile,
        background_tasks: BackgroundTasks | None = None,
    ) -> Dataset:
        logger.info(
            f"Starting dataset upload for project {project_id}, user {user_id}, file: {upload_file.filename}"
        )

        project = await self.project_service.get_project_for_user(project_id, user_id)
        if not project:
            logger.warning(f"Project {project_id} not found for user {user_id}")
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        extension = self._validate_file_metadata(upload_file.filename or "")
        previous_dataset_path = project.dataset_path
        temp_path: str | None = None
        persisted_path: str | None = None
        cleanup_temp_now = False

        try:
            datasets_prefix = get_settings().datasets_prefix
            if is_s3_configured():
                temp_path, file_size = await save_upload_to_tempfile(upload_file, suffix=extension)
                safe_name = f"{uuid4()}_{Path(upload_file.filename or 'dataset').name}"
                storage_key = build_storage_key(datasets_prefix, user_id, project.project_slug, safe_name)
                resolved_type = _resolve_dataset_content_type(
                    upload_file.filename or safe_name, upload_file.content_type
                )
                persisted_path = await stream_file_to_s3_async(temp_path, storage_key, content_type=resolved_type)
                stored_file_path = persisted_path
                analysis_path = temp_path
                cleanup_temp_in_bg = True
            else:
                target_dir = build_dataset_directory(user_id, project.project_slug)
                absolute_path, file_size = await save_upload_file(upload_file, target_dir)
                persisted_path = absolute_path
                stored_file_path = build_public_storage_path(
                    datasets_prefix, user_id, project.project_slug, os.path.basename(absolute_path)
                )
                analysis_path = absolute_path
                cleanup_temp_in_bg = False

            dataset = Dataset(
                project_id=project.project_id,
                file_name=upload_file.filename or os.path.basename(analysis_path),
                file_path=stored_file_path,
                file_size=file_size,
                file_type=extension.lstrip("."),
                modality=resolve_modality_for_extension(extension),
                status=DatasetStatus.PROCESSING,
            )
            self.session.add(dataset)
            project.dataset_path = stored_file_path
            project.dataset_file_name = dataset.file_name
            await self.session.commit()
            await self.session.refresh(dataset)

            if previous_dataset_path and previous_dataset_path != stored_file_path:
                await delete_storage_object_async(previous_dataset_path, allowed_user_id=user_id)

            await invalidate_dataset_cache(project.project_id)
            await invalidate_user_projects_cache(user_id)

            if background_tasks:
                background_tasks.add_task(
                    analyze_dataset_background,
                    dataset.dataset_id,
                    analysis_path,
                    cleanup_temp_in_bg,
                )
            else:
                cleanup_temp_now = cleanup_temp_in_bg
                summary = await analyze_dataset_async(analysis_path)
                dataset.summary = summary
                dataset.status = DatasetStatus.READY
                await self.session.commit()

            return dataset

        except HTTPException:
            if temp_path and os.path.exists(temp_path):
                try:
                    os.remove(temp_path)
                except OSError:
                    pass
            if persisted_path:
                await delete_storage_object_async(persisted_path, allowed_user_id=user_id)
            raise
        except Exception as e:
            logger.error(f"Error during dataset upload: {str(e)}", exc_info=True)
            await self.session.rollback()
            if temp_path and os.path.exists(temp_path):
                try:
                    os.remove(temp_path)
                except OSError:
                    pass
            if persisted_path:
                await delete_storage_object_async(persisted_path, allowed_user_id=user_id)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to upload dataset. Please try again.",
            )
        finally:
            if cleanup_temp_now and temp_path and os.path.exists(temp_path):
                try:
                    os.remove(temp_path)
                except OSError:
                    pass

    async def get_latest_dataset_for_download(self, project_id: UUID, user_id: str) -> Dataset:
        # Single joined query verifies ownership and prefers the project's active dataset_path.
        dataset = await self.session.scalar(
            select(Dataset)
            .join(Project, Dataset.project_id == Project.project_id)
            .where(Project.project_id == project_id, Project.user_id == user_id)
            .order_by(
                case((Dataset.file_path == Project.dataset_path, 0), else_=1).asc(),
                Dataset.uploaded_at.desc(),
            )
            .limit(1)
        )
        if dataset is not None:
            return dataset

        # Disambiguate missing/unauthorized project vs. project with no dataset only on miss.
        project = await self.project_service.get_project_for_user(project_id, user_id)
        if not project:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found")

    async def get_dataset_download_url(
        self, project_id: UUID, user_id: str
    ) -> tuple[str | None, str]:
        dataset = await self.get_latest_dataset_for_download(project_id, user_id)
        if is_s3_path(dataset.file_path) and is_s3_configured():
            url = await create_presigned_download_url_async(
                dataset.file_path,
                filename=dataset.file_name,
                content_type=_resolve_dataset_content_type(dataset.file_name),
            )
            return url, dataset.file_name
        return None, dataset.file_name

    async def use_sample_dataset(
        self,
        project_id: UUID,
        user_id: str,
        sample_id: str,
    ) -> Dataset:
        sample = get_sample_dataset(sample_id)
        if not sample or not sample.file_path.exists():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Sample dataset '{sample_id}' not found",
            )

        project = await self.project_service.get_project_for_user(project_id, user_id)
        if not project:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

        raw_bytes = await asyncio.to_thread(sample.file_path.read_bytes)
        file_size = len(raw_bytes)
        previous_dataset_path = project.dataset_path
        datasets_prefix = get_settings().datasets_prefix
        safe_name = f"{uuid4()}_{sample.file_name}"
        persisted_path: str | None = None

        try:
            if is_s3_configured():
                storage_key = build_storage_key(datasets_prefix, user_id, project.project_slug, safe_name)
                persisted_path = await put_bytes_to_s3_async(
                    storage_key,
                    raw_bytes,
                    content_type="text/csv",
                )
                stored_file_path = persisted_path
            else:
                target_dir = build_dataset_directory(user_id, project.project_slug)
                absolute_path = os.path.join(target_dir, safe_name)

                def _write_sample_file() -> None:
                    ensure_directory(target_dir)
                    with open(absolute_path, "wb") as f:
                        f.write(raw_bytes)

                await asyncio.to_thread(_write_sample_file)
                persisted_path = absolute_path
                stored_file_path = build_public_storage_path(
                    datasets_prefix, user_id, project.project_slug, safe_name
                )

            summary = await asyncio.to_thread(
                _get_cached_sample_summary_sync, sample_id, sample.file_path
            )

            dataset = Dataset(
                project_id=project.project_id,
                file_name=sample.file_name,
                file_path=stored_file_path,
                file_size=file_size,
                file_type="csv",
                status=DatasetStatus.READY,
                summary=summary,
            )
            self.session.add(dataset)
            project.dataset_path = stored_file_path
            project.dataset_file_name = sample.file_name
            await self.session.commit()
            await self.session.refresh(dataset)

            if previous_dataset_path and previous_dataset_path != stored_file_path:
                await delete_storage_object_async(previous_dataset_path, allowed_user_id=user_id)

            await invalidate_dataset_cache(project.project_id)
            await invalidate_user_projects_cache(user_id)

            return dataset
        except HTTPException:
            if persisted_path:
                await delete_storage_object_async(persisted_path, allowed_user_id=user_id)
            raise
        except Exception as exc:
            logger.error(f"Failed to load sample dataset for project {project_id}: {exc}", exc_info=True)
            await self.session.rollback()
            if persisted_path:
                await delete_storage_object_async(persisted_path, allowed_user_id=user_id)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to load sample dataset. Please try again.",
            ) from exc

    async def get_dataset_summary(self, project_id: UUID, user_id: str) -> dict:
        dataset = await self.get_latest_dataset_for_download(project_id, user_id)

        # Serve from Redis when available and the stored summary isn't stale/unsplit.
        cached = await get_cached_dataset_summary(project_id)
        if (
            cached
            and str(cached.get("dataset_id")) == str(dataset.dataset_id)
            and not summary_looks_unsplit(cached.get("summary"))
        ):
            return cached

        async def _compute_summary_and_cache() -> dict:
            rechecked = await get_cached_dataset_summary(project_id)
            if (
                rechecked
                and str(rechecked.get("dataset_id")) == str(dataset.dataset_id)
                and not summary_looks_unsplit(rechecked.get("summary"))
            ):
                return rechecked

            summary = dataset.summary
            effective_modality = getattr(dataset, "modality", None) or resolve_modality_for_extension(
                Path(dataset.file_name or "").suffix.lower()
            )
            # Self-heal legacy complex datasets (.zip/image/audio/video/array) that were never profiled
            # or were erroneously labeled tabular before modality columns existed.
            needs_complex_reprofile = effective_modality != "tabular" and (
                not isinstance(summary, dict) or summary.get("modality") in {None, "tabular"}
            )
            if needs_complex_reprofile:
                try:
                    from services.profilers import profile_complex_dataset

                    if is_s3_path(dataset.file_path):
                        if is_s3_configured():
                            ext = Path(dataset.file_name or "").suffix.lower() or ".bin"

                            def _profile_s3_complex() -> tuple[str, dict, list[dict]]:
                                with download_s3_to_tempfile(dataset.file_path, suffix=ext) as tmp:
                                    return profile_complex_dataset(tmp, dataset.file_name)

                            eff_mod, c_summary, c_assets = await asyncio.to_thread(_profile_s3_complex)
                            effective_modality = eff_mod
                            summary = c_summary
                            dataset.modality = eff_mod
                            dataset.asset_count = len(c_assets)
                            dataset.summary = c_summary
                            dataset.status = DatasetStatus.READY
                            await self.session.commit()
                    else:
                        resolved = resolve_storage_path(dataset.file_path, allowed_user_id=user_id)
                        if Path(resolved).exists():
                            eff_mod, c_summary, c_assets = await asyncio.to_thread(
                                profile_complex_dataset, resolved, dataset.file_name
                            )
                            effective_modality = eff_mod
                            summary = c_summary
                            dataset.modality = eff_mod
                            dataset.asset_count = len(c_assets)
                            dataset.summary = c_summary
                            dataset.status = DatasetStatus.READY
                            manifest_file = Path(resolved).parent / f"{dataset.dataset_id}_manifest.json"
                            await asyncio.to_thread(
                                manifest_file.write_bytes,
                                json.dumps({"modality": eff_mod, "assets": c_assets}, ensure_ascii=False).encode("utf-8"),
                            )
                            dataset.manifest_path = str(manifest_file)
                            await self.session.commit()
                except Exception as exc:
                    logger.warning(f"Failed to re-profile complex dataset {project_id}: {exc}")
            elif effective_modality == "tabular" and summary_looks_unsplit(summary):
                try:
                    if is_s3_path(dataset.file_path):
                        if is_s3_configured():
                            summary = await analyze_dataset_async(dataset.file_path)
                    else:
                        resolved = resolve_storage_path(dataset.file_path, allowed_user_id=user_id)
                        if Path(resolved).exists():
                            summary = await analyze_dataset_async(resolved)
                    if summary and not summary_looks_unsplit(summary):
                        dataset.summary = summary
                        await self.session.commit()
                        await invalidate_dataset_cache(project_id)
                except Exception as exc:
                    logger.warning(f"Failed to re-analyze unsplit dataset summary for {project_id}: {exc}")

            if isinstance(summary, dict) and summary.get("modality") in {"image", "audio", "video", "array", "archive"}:
                effective_modality = str(summary["modality"])

            payload = {
                "dataset_id": dataset.dataset_id,
                "project_id": dataset.project_id,
                "file_name": dataset.file_name,
                "file_size": dataset.file_size,
                "file_type": dataset.file_type,
                "modality": effective_modality,
                "asset_count": dataset.asset_count,
                "manifest_path": dataset.manifest_path,
                "status": dataset.status.value if hasattr(dataset.status, "value") else str(dataset.status),
                "uploaded_at": dataset.uploaded_at,
                "summary": summary,
                "can_revert": self._can_revert_dataset(dataset, user_id),
            }
            if summary and not summary_looks_unsplit(summary):
                await set_cached_dataset_summary(project_id, payload)
            return payload

        return await run_singleflight(f"summary:{project_id}:{dataset.dataset_id}", _compute_summary_and_cache)

    async def get_dataset_eda(
        self,
        project_id: UUID,
        user_id: str,
        target_column: str | None = None,
        include_ai: bool = True,
    ) -> dict:
        dataset = await self.get_latest_dataset_for_download(project_id, user_id)
        ext = Path(dataset.file_name or "").suffix.lower()
        modality = dataset.modality if dataset.modality and dataset.modality != "tabular" else resolve_modality_for_extension(ext)
        if modality != "tabular":
            from services.complex_eda_service import compute_complex_eda_async

            variant_raw = f"complex|{dataset.dataset_id}|{modality}|{int(include_ai)}"
            variant = hashlib.sha256(variant_raw.encode("utf-8")).hexdigest()[:16]
            cached = await get_cached_dataset_eda(project_id, variant)
            if cached is not None:
                return cached

            summary = dataset.summary if isinstance(dataset.summary, dict) else {}
            assets: list[dict] = []
            if dataset.manifest_path:
                try:
                    if is_s3_path(dataset.manifest_path) and is_s3_configured():
                        def _read_s3_manifest() -> bytes:
                            with download_s3_to_tempfile(dataset.manifest_path, suffix=".json") as tmp:
                                return Path(tmp).read_bytes()

                        raw = await asyncio.to_thread(_read_s3_manifest)
                    else:
                        local_manifest = Path(dataset.manifest_path)
                        raw = await asyncio.to_thread(local_manifest.read_bytes) if local_manifest.exists() else b""
                    if raw:
                        parsed = json.loads(raw.decode("utf-8"))
                        if isinstance(parsed, dict) and isinstance(parsed.get("assets"), list):
                            assets = parsed["assets"]
                except Exception as exc:
                    logger.warning(f"Failed to read manifest for complex EDA {dataset.dataset_id}: {exc}")

            payload = await compute_complex_eda_async(
                dataset_id=str(dataset.dataset_id),
                project_id=str(dataset.project_id),
                file_name=dataset.file_name,
                file_size=int(dataset.file_size or 0),
                modality=modality,
                summary=summary,
                assets=assets,
                include_ai=include_ai,
            )
            eda_tokens = int(((payload.get("technical_analysis") or {}).get("tokens_used")) or 0)
            if eda_tokens > 0:
                try:
                    await TokenService(self.session).increment_tokens(
                        user_id=user_id,
                        project_id=project_id,
                        tokens_used=eda_tokens,
                        request_type=TokenRequestType.EDA,
                    )
                    await self.session.commit()
                except Exception as exc:
                    logger.warning(f"Failed to record complex EDA token usage for {user_id}: {exc}")
            await set_cached_dataset_eda(project_id, payload, variant=variant)
            return payload
        variant_raw = f"{dataset.dataset_id}|{target_column or ''}|{int(include_ai)}"
        variant = hashlib.sha256(variant_raw.encode("utf-8")).hexdigest()[:16]

        cached = await get_cached_dataset_eda(project_id, variant)
        if cached is not None:
            return cached

        async def _compute_and_cache() -> dict:
            rechecked = await get_cached_dataset_eda(project_id, variant)
            if rechecked is not None:
                return rechecked

            if is_s3_path(dataset.file_path):
                if not is_s3_configured():
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Dataset storage is not configured",
                    )
                storage_ref = dataset.file_path
            else:
                resolved_path = resolve_storage_path(dataset.file_path, allowed_user_id=user_id)
                if not Path(resolved_path).exists():
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Dataset file not found",
                    )
                storage_ref = resolved_path

            try:
                eda = await compute_dataset_eda_async(
                    storage_ref=storage_ref,
                    file_name=dataset.file_name,
                    requested_target=target_column,
                    include_ai=include_ai,
                )
            except Exception as exc:
                logger.error(f"Failed to compute EDA for project {project_id}: {exc}", exc_info=True)
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Failed to compute EDA report. Please try again.",
                ) from exc

            eda_tokens = int(((eda.get("technical_analysis") or {}).get("tokens_used")) or 0)
            if eda_tokens > 0:
                try:
                    await TokenService(self.session).increment_tokens(
                        user_id=user_id,
                        project_id=project_id,
                        tokens_used=eda_tokens,
                        request_type=TokenRequestType.EDA,
                    )
                    await self.session.commit()
                except Exception as exc:
                    logger.warning(f"Failed to record EDA token usage for {user_id}: {exc}")

            payload = {
                "dataset_id": str(dataset.dataset_id),
                "project_id": str(dataset.project_id),
                "file_name": dataset.file_name,
                **eda,
            }
            await set_cached_dataset_eda(project_id, payload, variant=variant)
            return payload

        return await run_singleflight(f"eda:{project_id}:{variant}", _compute_and_cache)

    async def get_shared_dataset_eda(
        self,
        share_token: str,
        target_column: str | None = None,
        include_ai: bool = True,
    ) -> dict:
        project = await self.session.scalar(
            select(Project).where(
                Project.share_token == share_token,
                Project.is_public.is_(True),
            )
        )
        if not project:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Shared EDA report not found or is private",
            )
        return await self.get_dataset_eda(
            project_id=project.project_id,
            user_id=project.user_id,
            target_column=target_column,
            include_ai=include_ai,
        )

    async def get_dataset_rows(
        self,
        project_id: UUID,
        user_id: str,
        page: int = 1,
        page_size: int = 50,
        missing_only: bool = False,
        missing_column: str | None = None,
        search: str | None = None,
        search_mode: str = "contains",
        column_filters: list[dict] | None = None,
        sort_by: str | None = None,
        sort_dir: str = "asc",
    ) -> dict:
        dataset = await self.get_latest_dataset_for_download(project_id, user_id)
        ext = Path(dataset.file_name or "").suffix.lower()
        modality = dataset.modality if dataset.modality and dataset.modality != "tabular" else resolve_modality_for_extension(ext)
        if modality != "tabular":
            return {
                "dataset_id": dataset.dataset_id,
                "project_id": dataset.project_id,
                "file_name": dataset.file_name,
                "file_type": dataset.file_type,
                "columns": [],
                "column_types": {},
                "missing_counts": {},
                "column_values": {},
                "total_rows": dataset.asset_count or 0,
                "filtered_rows": 0,
                "total_missing_rows": 0,
                "page": 1,
                "page_size": page_size,
                "total_pages": 1,
                "rows": [],
                "truncated": False,
                "can_revert": False,
            }

        query_descriptor = json.dumps(
            {
                "dataset_id": str(dataset.dataset_id),
                "page": page,
                "page_size": page_size,
                "missing_only": bool(missing_only),
                "missing_column": missing_column or "",
                "search": (search or "").strip() if search_mode == "regex" else (search or "").strip().lower(),
                "search_mode": search_mode,
                "column_filters": column_filters or [],
                "sort_by": sort_by or "",
                "sort_dir": sort_dir,
            },
            sort_keys=True,
        )
        query_hash = hashlib.sha256(query_descriptor.encode("utf-8")).hexdigest()[:24]
        cached = await get_cached_dataset_rows(project_id, query_hash)
        if cached is not None:
            return cached

        async def _compute_rows_and_cache() -> dict:
            rechecked = await get_cached_dataset_rows(project_id, query_hash)
            if rechecked is not None:
                return rechecked

            if is_s3_path(dataset.file_path):
                if not is_s3_configured():
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Dataset storage is not configured",
                    )
                storage_ref = dataset.file_path
            else:
                resolved_path = resolve_storage_path(dataset.file_path, allowed_user_id=user_id)
                if not Path(resolved_path).exists():
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Dataset file not found",
                    )
                storage_ref = resolved_path

            try:
                grid = await read_dataset_rows_async(
                    storage_ref,
                    page=page,
                    page_size=page_size,
                    missing_only=missing_only,
                    missing_column=missing_column,
                    search=search,
                    search_mode=search_mode,
                    column_filters=column_filters,
                    sort_by=sort_by,
                    sort_dir=sort_dir,
                )
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=str(exc),
                ) from exc
            except Exception as exc:
                logger.error(f"Failed to read dataset rows for project {project_id}: {exc}", exc_info=True)
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Failed to read dataset rows. Please try again.",
                ) from exc

            payload = {
                "dataset_id": dataset.dataset_id,
                "project_id": dataset.project_id,
                "file_name": dataset.file_name,
                "file_type": dataset.file_type,
                **grid,
                "can_revert": self._can_revert_dataset(dataset, user_id),
            }
            await set_cached_dataset_rows(project_id, query_hash, payload)
            return payload

        return await run_singleflight(f"rows:{project_id}:{query_hash}", _compute_rows_and_cache)

    @staticmethod
    def _can_revert_dataset(dataset: Dataset, user_id: str) -> bool:
        summary = dataset.summary if isinstance(dataset.summary, dict) else {}
        if summary.get("_is_modified") is False:
            return False
        if summary.get("_has_original_backup") and summary.get("_is_modified"):
            return True
        if is_s3_path(dataset.file_path):
            return False
        try:
            resolved = resolve_storage_path(dataset.file_path, allowed_user_id=user_id)
            return os.path.exists(f"{resolved}{ORIGINAL_BACKUP_SUFFIX}")
        except HTTPException:
            return False

    async def edit_dataset(
        self,
        project_id: UUID,
        user_id: str,
        edits: list[dict],
        delete_rows: list[int],
        add_rows: list[dict],
    ) -> dict:
        if not edits and not delete_rows and not add_rows:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No edits provided",
            )

        dataset = await self.get_latest_dataset_for_download(project_id, user_id)
        ext = Path(dataset.file_name or "").suffix.lower()
        effective_mod = (
            dataset.modality
            if dataset.modality and dataset.modality != "tabular"
            else resolve_modality_for_extension(ext)
        )
        if effective_mod != "tabular":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Inline cell editing is only supported for tabular CSV/Excel datasets.",
            )
        if is_s3_path(dataset.file_path):
            if not is_s3_configured():
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Dataset storage is not configured",
                )
            suffix = Path(dataset.file_name).suffix.lower() or ".csv"
            storage_key = extract_s3_key(dataset.file_path)
            backup_key = f"{storage_key}{ORIGINAL_BACKUP_SUFFIX}"
            try:
                if not await s3_object_exists_async(backup_key):
                    await copy_s3_object_async(storage_key, backup_key)

                def _edit_s3_sync() -> tuple[dict, bytes]:
                    with download_s3_to_tempfile(dataset.file_path, suffix=suffix) as temp_path:
                        from services.dataset_analyzer import _edit_local_dataset_file

                        edit_res = _edit_local_dataset_file(temp_path, edits, delete_rows, add_rows)
                        return edit_res, Path(temp_path).read_bytes()

                result, updated_bytes = await asyncio.to_thread(_edit_s3_sync)
                await put_bytes_to_s3_async(
                    storage_key,
                    updated_bytes,
                    content_type=_resolve_dataset_content_type(dataset.file_name),
                )
            except ValueError as exc:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
            except HTTPException:
                raise
            except Exception as exc:
                logger.error(f"Failed to edit S3 dataset for project {project_id}: {exc}", exc_info=True)
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Failed to save dataset edits. Please try again.",
                ) from exc
        else:
            resolved_path = resolve_storage_path(dataset.file_path, allowed_user_id=user_id)
            if not Path(resolved_path).exists():
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Dataset file not found",
                )
            backup_path = f"{resolved_path}{ORIGINAL_BACKUP_SUFFIX}"
            try:
                if not os.path.exists(backup_path):
                    await asyncio.to_thread(shutil.copy2, resolved_path, backup_path)
                result = await edit_dataset_file_async(resolved_path, edits, delete_rows, add_rows)
            except ValueError as exc:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
            except Exception as exc:
                logger.error(f"Failed to edit dataset for project {project_id}: {exc}", exc_info=True)
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Failed to save dataset edits. Please try again.",
                ) from exc

        updated_summary = dict(result["summary"]) if isinstance(result.get("summary"), dict) else {}
        updated_summary["_has_original_backup"] = True
        updated_summary["_is_modified"] = True
        result["summary"] = updated_summary

        dataset.file_size = result["file_size"]
        dataset.summary = updated_summary
        dataset.status = DatasetStatus.READY
        await self.session.commit()
        await self.session.refresh(dataset)
        await invalidate_dataset_cache(project_id)

        return {
            "dataset_id": dataset.dataset_id,
            "project_id": dataset.project_id,
            "file_name": dataset.file_name,
            **result,
            "can_revert": True,
        }

    async def audit_dataset_cleaning(self, project_id: UUID, user_id: str) -> dict:
        from services.data_cleaning_service import _audit_local_file, audit_dataset_traps_async

        dataset = await self.get_latest_dataset_for_download(project_id, user_id)
        ext = Path(dataset.file_name or "").suffix.lower()
        effective_mod = (
            dataset.modality
            if dataset.modality and dataset.modality != "tabular"
            else resolve_modality_for_extension(ext)
        )
        if effective_mod != "tabular":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Tabular data cleaning is only supported for CSV/Excel datasets.",
            )
        cached_audit = await get_cached_dataset_cleaning_audit(project_id)
        if (
            isinstance(cached_audit, dict)
            and str(cached_audit.get("_dataset_id")) == str(dataset.dataset_id)
        ):
            return {k: v for k, v in cached_audit.items() if k != "_dataset_id"}
        try:
            if is_s3_path(dataset.file_path) and is_s3_configured():
                def _audit_s3() -> dict:
                    with download_s3_to_tempfile(dataset.file_path, suffix=ext or ".csv") as tmp:
                        return _audit_local_file(tmp)

                audit = await asyncio.to_thread(_audit_s3)
            else:
                resolved = resolve_storage_path(dataset.file_path, allowed_user_id=user_id)
                if not Path(resolved).exists():
                    raise HTTPException(status_code=404, detail="Dataset file not found")
                audit = await audit_dataset_traps_async(resolved)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        summary = dataset.summary if isinstance(dataset.summary, dict) else {}
        audit["cleaning_recipe"] = summary.get("cleaning_recipe") or []
        audit["can_revert"] = self._can_revert_dataset(dataset, user_id)
        await set_cached_dataset_cleaning_audit(
            project_id,
            {"_dataset_id": str(dataset.dataset_id), **audit},
        )
        return audit

    async def preview_dataset_cleaning(
        self,
        project_id: UUID,
        user_id: str,
        *,
        op: str,
        column: str | None = None,
        params: dict | None = None,
    ) -> dict:
        from services.data_cleaning_service import _preview_local_file, preview_cleaning_async

        dataset = await self.get_latest_dataset_for_download(project_id, user_id)
        ext = Path(dataset.file_name or "").suffix.lower()
        try:
            if is_s3_path(dataset.file_path) and is_s3_configured():
                def _preview_s3() -> dict:
                    with download_s3_to_tempfile(dataset.file_path, suffix=ext or ".csv") as tmp:
                        return _preview_local_file(tmp, op, column, params)

                return await asyncio.to_thread(_preview_s3)
            resolved = resolve_storage_path(dataset.file_path, allowed_user_id=user_id)
            if not Path(resolved).exists():
                raise HTTPException(status_code=404, detail="Dataset file not found")
            return await preview_cleaning_async(resolved, op, column, params)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    async def apply_dataset_cleaning(
        self,
        project_id: UUID,
        user_id: str,
        *,
        op: str,
        column: str | None = None,
        params: dict | None = None,
    ) -> dict:
        from services.data_cleaning_service import _apply_local_file, apply_cleaning_async

        dataset = await self.get_latest_dataset_for_download(project_id, user_id)
        ext = Path(dataset.file_name or "").suffix.lower()
        existing_summary = dataset.summary if isinstance(dataset.summary, dict) else {}
        existing_recipe = existing_summary.get("cleaning_recipe") or []
        try:
            if is_s3_path(dataset.file_path):
                if not is_s3_configured():
                    raise HTTPException(status_code=404, detail="Dataset storage is not configured")
                storage_key = extract_s3_key(dataset.file_path)
                backup_key = f"{storage_key}{ORIGINAL_BACKUP_SUFFIX}"
                if not await s3_object_exists_async(backup_key):
                    await copy_s3_object_async(storage_key, backup_key)

                def _clean_s3() -> tuple[dict, bytes]:
                    with download_s3_to_tempfile(dataset.file_path, suffix=ext or ".csv") as tmp:
                        res = _apply_local_file(tmp, op, column, params, existing_recipe)
                        return res, Path(tmp).read_bytes()

                result, updated_bytes = await asyncio.to_thread(_clean_s3)
                await put_bytes_to_s3_async(
                    storage_key,
                    updated_bytes,
                    content_type=_resolve_dataset_content_type(dataset.file_name),
                )
            else:
                resolved = resolve_storage_path(dataset.file_path, allowed_user_id=user_id)
                if not Path(resolved).exists():
                    raise HTTPException(status_code=404, detail="Dataset file not found")
                backup_path = f"{resolved}{ORIGINAL_BACKUP_SUFFIX}"
                if not os.path.exists(backup_path):
                    await asyncio.to_thread(shutil.copy2, resolved, backup_path)
                result = await apply_cleaning_async(resolved, op, column, params, existing_recipe)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        updated_summary = dict(result["summary"])
        updated_summary["_has_original_backup"] = True
        updated_summary["_is_modified"] = True
        result["summary"] = updated_summary

        dataset.file_size = result["file_size"]
        dataset.summary = updated_summary
        dataset.status = DatasetStatus.READY
        await self.session.commit()
        await self.session.refresh(dataset)
        await invalidate_dataset_cache(project_id)

        return {
            "dataset_id": dataset.dataset_id,
            "project_id": dataset.project_id,
            "file_name": dataset.file_name,
            **result,
            "can_revert": True,
        }

    async def revert_dataset_to_original(
        self,
        project_id: UUID,
        user_id: str,
    ) -> dict:
        """Restore the dataset file to its original uploaded bytes before inline edits."""
        dataset = await self.get_latest_dataset_for_download(project_id, user_id)

        if is_s3_path(dataset.file_path):
            if not is_s3_configured():
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Dataset storage is not configured",
                )
            storage_key = extract_s3_key(dataset.file_path)
            backup_key = f"{storage_key}{ORIGINAL_BACKUP_SUFFIX}"
            if not await s3_object_exists_async(backup_key):
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Original uploaded file backup not found (dataset has not been edited).",
                )
            try:
                await copy_s3_object_async(backup_key, storage_key)
                suffix = Path(dataset.file_name).suffix.lower() or ".csv"

                def _analyze_reverted_s3() -> tuple[int, dict]:
                    with download_s3_to_tempfile(dataset.file_path, suffix=suffix) as temp_path:
                        from services.dataset_analyzer import analyze_dataset_file

                        return os.path.getsize(temp_path), analyze_dataset_file(temp_path)

                restored_size, restored_summary = await asyncio.to_thread(_analyze_reverted_s3)
            except HTTPException:
                raise
            except Exception as exc:
                logger.error(f"Failed to revert S3 dataset for project {project_id}: {exc}", exc_info=True)
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Failed to revert dataset. Please try again.",
                ) from exc
        else:
            resolved_path = resolve_storage_path(dataset.file_path, allowed_user_id=user_id)
            backup_path = f"{resolved_path}{ORIGINAL_BACKUP_SUFFIX}"
            if not os.path.exists(backup_path):
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Original uploaded file backup not found (dataset has not been edited).",
                )
            try:
                await asyncio.to_thread(shutil.copy2, backup_path, resolved_path)
                invalidate_excel_sidecar(resolved_path)
                restored_size = os.path.getsize(resolved_path)
                restored_summary = await analyze_dataset_async(resolved_path)
            except HTTPException:
                raise
            except Exception as exc:
                logger.error(f"Failed to revert dataset for project {project_id}: {exc}", exc_info=True)
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Failed to revert dataset. Please try again.",
                ) from exc

        clean_summary = dict(restored_summary) if isinstance(restored_summary, dict) else {}
        clean_summary["_has_original_backup"] = True
        clean_summary["_is_modified"] = False

        dataset.file_size = restored_size
        dataset.summary = clean_summary
        dataset.status = DatasetStatus.READY
        await self.session.commit()
        await self.session.refresh(dataset)
        await invalidate_dataset_cache(project_id)

        return {
            "dataset_id": dataset.dataset_id,
            "project_id": dataset.project_id,
            "file_name": dataset.file_name,
            "file_size": restored_size,
            "applied_edits": 0,
            "deleted_rows": 0,
            "added_rows": 0,
            "summary": clean_summary,
            "can_revert": False,
        }

    async def get_dataset_assets(
        self,
        project_id: UUID,
        user_id: str,
        *,
        page: int = 1,
        page_size: int = 24,
        label: str | None = None,
        flag: str | None = None,
        search: str | None = None,
        prefix: str | None = None,
    ) -> dict:
        dataset = await self.get_latest_dataset_for_download(project_id, user_id)
        assets_desc = json.dumps(
            {
                "dataset_id": str(dataset.dataset_id),
                "page": int(page),
                "page_size": int(page_size),
                "label": (label or "").strip().lower(),
                "flag": (flag or "").strip().lower(),
                "search": (search or "").strip().lower(),
                "prefix": (prefix or "").strip().replace("\\", "/").strip("/"),
            },
            sort_keys=True,
        )
        assets_hash = hashlib.sha256(assets_desc.encode("utf-8")).hexdigest()[:24]
        cached_assets = await get_cached_dataset_assets(project_id, assets_hash)
        if cached_assets is not None:
            return cached_assets
        assets: list[dict] = []
        manifest_path = dataset.manifest_path

        if manifest_path:
            try:
                if is_s3_path(manifest_path) and is_s3_configured():
                    def _read_s3_assets_manifest() -> bytes:
                        with download_s3_to_tempfile(manifest_path, suffix=".json") as tmp:
                            return Path(tmp).read_bytes()

                    raw = await asyncio.to_thread(_read_s3_assets_manifest)
                else:
                    local_manifest = Path(manifest_path)
                    raw = await asyncio.to_thread(local_manifest.read_bytes) if local_manifest.exists() else b""
                if raw:
                    parsed = json.loads(raw.decode("utf-8"))
                    if isinstance(parsed, dict) and isinstance(parsed.get("assets"), list):
                        assets = parsed["assets"]
            except Exception as exc:
                logger.warning(f"Failed to read manifest for dataset {dataset.dataset_id}: {exc}")

        label_counts: dict[str, int] = {}
        folder_counts: dict[str, int] = {}
        for item in assets:
            lbl = str(item.get("label") or "unlabeled")
            label_counts[lbl] = label_counts.get(lbl, 0) + 1
            raw_path = str(item.get("path") or "").replace("\\", "/").strip("/")
            if "/" in raw_path:
                folder = raw_path.rsplit("/", 1)[0]
                folder_counts[folder] = folder_counts.get(folder, 0) + 1
            else:
                folder_counts["/"] = folder_counts.get("/", 0) + 1

        filtered = assets
        if prefix and prefix.strip():
            norm_prefix = prefix.strip().replace("\\", "/").strip("/")
            if norm_prefix == "":
                filtered = [
                    a for a in filtered
                    if "/" not in str(a.get("path") or "").replace("\\", "/").strip("/")
                ]
            else:
                filtered = [
                    a for a in filtered
                    if str(a.get("path") or "").replace("\\", "/").strip("/").startswith(f"{norm_prefix}/")
                ]
        if label and label.strip():
            target_lbl = label.strip().lower()
            filtered = [a for a in filtered if str(a.get("label") or "").lower() == target_lbl]
        if flag and flag.strip():
            target_flag = flag.strip().lower()
            filtered = [a for a in filtered if target_flag in [str(f).lower() for f in a.get("flags", [])]]
        if search and search.strip():
            needle = search.strip().lower()
            filtered = [
                a for a in filtered
                if needle in str(a.get("name") or "").lower() or needle in str(a.get("path") or "").lower()
            ]

        total_assets = len(assets)
        filtered_assets = len(filtered)
        safe_page_size = max(1, min(int(page_size), 100))
        total_pages = max(1, (filtered_assets + safe_page_size - 1) // safe_page_size)
        safe_page = max(1, min(int(page), total_pages))
        start = (safe_page - 1) * safe_page_size
        page_items = filtered[start : start + safe_page_size]

        payload = {
            "dataset_id": dataset.dataset_id,
            "project_id": dataset.project_id,
            "modality": dataset.modality,
            "total_assets": total_assets,
            "filtered_assets": filtered_assets,
            "page": safe_page,
            "page_size": safe_page_size,
            "total_pages": total_pages,
            "labels": dict(sorted(label_counts.items(), key=lambda x: -x[1])[:50]),
            "folders": dict(sorted(folder_counts.items(), key=lambda x: x[0])[:200]),
            "assets": page_items,
        }
        await set_cached_dataset_assets(project_id, assets_hash, payload)
        return payload

    async def get_media_preview(
        self,
        project_id: UUID,
        user_id: str,
        member_path: str | None = None,
    ) -> tuple[bytes, str]:
        """Safely read a single image/audio/video file or one validated member inside a .zip."""
        import zipfile
        from utils.zip_guard import is_safe_zip_member_path

        dataset = await self.get_latest_dataset_for_download(project_id, user_id)
        ext = Path(dataset.file_name).suffix.lower()
        max_preview_bytes = 25 * 1024 * 1024  # 25 MiB cap for inline browser previews

        def _read_bytes(local_path: str) -> tuple[bytes, str]:
            if ext == ".zip":
                if not member_path or not is_safe_zip_member_path(member_path):
                    raise HTTPException(status_code=400, detail="A valid archive member path is required.")
                with zipfile.ZipFile(local_path, "r") as zf:
                    if member_path not in zf.namelist():
                        raise HTTPException(status_code=404, detail="Archive member not found.")
                    info = zf.getinfo(member_path)
                    if info.file_size > max_preview_bytes:
                        raise HTTPException(status_code=413, detail="Preview file exceeds 25 MiB inline limit.")
                    member_ext = Path(member_path).suffix.lower()
                    if member_ext in {".txt", ".md", ".csv", ".tsv", ".json", ".jsonl", ".yaml", ".yml", ".xml"}:
                        content_type = "text/plain; charset=utf-8"
                        raw_member = zf.read(member_path)[: 64 * 1024]
                        return raw_member, content_type
                    content_type = _resolve_dataset_content_type(member_path)
                    return zf.read(member_path), content_type
            p = Path(local_path)
            if not p.exists():
                raise HTTPException(status_code=404, detail="Dataset file not found.")
            if p.stat().st_size > max_preview_bytes:
                raise HTTPException(status_code=413, detail="Preview file exceeds 25 MiB inline limit.")
            return p.read_bytes(), _resolve_dataset_content_type(dataset.file_name)

        if is_s3_path(dataset.file_path) and is_s3_configured():
            def _read_s3_preview() -> tuple[bytes, str]:
                with download_s3_to_tempfile(dataset.file_path, suffix=ext or ".bin") as tmp:
                    return _read_bytes(tmp)

            return await asyncio.to_thread(_read_s3_preview)
        resolved = resolve_storage_path(dataset.file_path, allowed_user_id=user_id)
        return await asyncio.to_thread(_read_bytes, resolved)
