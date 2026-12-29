"""Modality-aware dataset profiler router for complex data (array, image, audio, video, zip)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from constants import resolve_modality_for_extension
from services.profilers.array_profiler import profile_array_file
from services.profilers.audio_profiler import profile_audio_file, profile_audio_zip
from services.profilers.image_profiler import profile_image_file, profile_image_zip
from services.profilers.video_profiler import profile_video_file, profile_video_zip
from utils.zip_guard import ZipValidationError, inspect_zip_archive


def profile_complex_dataset(
    local_path: str | Path,
    display_name: str,
) -> tuple[str, dict[str, Any], list[dict[str, Any]]]:
    """Profile non-tabular files and .zip bundles.

    Returns ``(effective_modality, summary_dict, manifest_assets)``.
    """
    p = Path(local_path)
    ext = Path(display_name or p.name).suffix.lower()
    modality = resolve_modality_for_extension(ext)

    if modality == "archive":
        inspection = inspect_zip_archive(p)
        dom = inspection.dominant_modality
        if dom == "image":
            summary, assets = profile_image_zip(p, display_name)
        elif dom == "audio":
            summary, assets = profile_audio_zip(p, display_name)
        elif dom == "video":
            summary, assets = profile_video_zip(p, display_name)
        else:
            assets = [
                {
                    "asset_id": f"zip_{idx}",
                    "name": Path(entry).name,
                    "path": entry,
                    "modality": dom,
                    "label": "file",
                    "size_bytes": 0,
                    "flags": [],
                    "metadata": {},
                }
                for idx, entry in enumerate(inspection.valid_entries[:500])
            ]
            summary = {
                "modality": dom,
                "domain": dom,
                "problem_type": dom,
                "source_name": display_name,
                "is_archive": True,
                "asset_count": inspection.file_count,
                "rows": inspection.file_count,
                "columns": 0,
                "modality_counts": inspection.modality_counts,
                "metadata_entries": inspection.metadata_entries[:20],
                "total_uncompressed_bytes": inspection.total_uncompressed_bytes,
                "warnings": inspection.warnings,
            }
        summary["archive_stats"] = {
            "file_count": inspection.file_count,
            "total_compressed_bytes": inspection.total_compressed_bytes,
            "total_uncompressed_bytes": inspection.total_uncompressed_bytes,
            "metadata_entries": inspection.metadata_entries[:20],
        }
        return dom, summary, assets

    if modality == "image":
        summary, assets = profile_image_file(p, display_name)
        return "image", summary, assets
    if modality == "audio":
        summary, assets = profile_audio_file(p, display_name)
        return "audio", summary, assets
    if modality == "video":
        summary, assets = profile_video_file(p, display_name)
        return "video", summary, assets
    if modality == "array":
        summary, assets = profile_array_file(p, display_name)
        return "array", summary, assets

    raise ZipValidationError(f"Unsupported complex data modality for extension: {ext}")
