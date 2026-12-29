"""Zero-trust validation helpers for uploaded .zip dataset bundles and magic-byte sniffing.

Every check runs on the central directory before any entry is decompressed, preventing:
- Zip-slip path traversal (``..``, leading ``/``, drive letters)
- Symlink entries (Unix mode ``S_IFLNK``)
- Encrypted / password-protected archives
- Nested archives (``.zip``, ``.tar``, ``.gz``, ``.rar``, ``.7z``)
- Zip-bombs (entry count, per-entry size, total uncompressed size, compression ratio)
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
import stat
import zipfile

from constants import (
    AUDIO_EXTENSIONS,
    IMAGE_EXTENSIONS,
    MAX_ZIP_COMPRESSION_RATIO,
    MAX_ZIP_ENTRY_BYTES,
    MAX_ZIP_FILES,
    MAX_ZIP_TEXT_COMPRESSION_RATIO,
    MAX_ZIP_UNCOMPRESSED_BYTES,
    VIDEO_EXTENSIONS,
)

NESTED_ARCHIVE_EXTENSIONS = frozenset({".zip", ".tar", ".gz", ".tgz", ".bz2", ".xz", ".rar", ".7z"})
METADATA_TEXT_EXTENSIONS = frozenset({".csv", ".tsv", ".json", ".jsonl", ".txt", ".yaml", ".yml", ".xml"})
IGNORED_SYSTEM_NAMES = frozenset({"__MACOSX", ".DS_Store", "Thumbs.db", "desktop.ini"})


class ZipValidationError(ValueError):
    """Raised when an uploaded archive fails safety checks."""


@dataclass(frozen=True)
class ZipInspectionResult:
    file_count: int
    total_compressed_bytes: int
    total_uncompressed_bytes: int
    dominant_modality: str
    modality_counts: dict[str, int] = field(default_factory=dict)
    valid_entries: list[str] = field(default_factory=list)
    metadata_entries: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def is_ignored_zip_member(name: str) -> bool:
    parts = PurePosixPath(name).parts
    if not parts:
        return True
    return any(part in IGNORED_SYSTEM_NAMES or part.startswith("._") for part in parts)


def is_safe_zip_member_path(name: str) -> bool:
    if not name or "\x00" in name:
        return False
    normalized = name.replace("\\", "/")
    if normalized.startswith("/") or normalized.startswith("~"):
        return False
    # Reject Windows drive letters like C:/foo
    if len(normalized) >= 2 and normalized[1] == ":" and normalized[0].isalpha():
        return False
    parts = PurePosixPath(normalized).parts
    return all(part != ".." for part in parts)


def sniff_magic_modality(header: bytes) -> str | None:
    """Best-effort MIME/modality detection from leading file bytes."""
    if not header:
        return None
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image"
    if header.startswith(b"\xff\xd8\xff"):
        return "image"
    if len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "image"
    if len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WAVE":
        return "audio"
    if header.startswith(b"fLaC") or header.startswith(b"OggS"):
        return "audio"
    if header.startswith(b"ID3") or (len(header) >= 2 and header[0] == 0xFF and (header[1] & 0xE0) == 0xE0):
        return "audio"
    if header.startswith(b"\x1a\x45\xdf\xa3"):
        return "video"
    if len(header) >= 12 and header[4:8] == b"ftyp":
        brand = header[8:12]
        if brand in {b"M4A ", b"M4B ", b"M4P "}:
            return "audio"
        return "video"
    if header.startswith(b"PK\x03\x04"):
        return "archive"
    if header.startswith(b"\x93NUMPY"):
        return "array"
    if header.startswith(b"PAR1"):
        return "array"
    if header.startswith(b"\x89HDF\r\n\x1a\n"):
        return "array"
    return None


def verify_file_magic_matches_modality(path: str | Path, expected_modality: str) -> bool:
    """Return True when file header matches expected modality (tolerant for text/unknown)."""
    try:
        with open(path, "rb") as fh:
            header = fh.read(32)
    except OSError:
        return False
    detected = sniff_magic_modality(header)
    if detected is None:
        return expected_modality in {"tabular", "array"}
    if expected_modality == "archive":
        return detected == "archive"
    if expected_modality == "array":
        return detected in {"array", "archive"}  # .npz is a zip container
    return detected == expected_modality


def inspect_zip_archive(
    zip_path: str | Path,
    *,
    max_files: int = MAX_ZIP_FILES,
    max_uncompressed_bytes: int = MAX_ZIP_UNCOMPRESSED_BYTES,
    max_entry_bytes: int = MAX_ZIP_ENTRY_BYTES,
    max_ratio: float = MAX_ZIP_COMPRESSION_RATIO,
    max_text_ratio: float = MAX_ZIP_TEXT_COMPRESSION_RATIO,
) -> ZipInspectionResult:
    """Validate a .zip archive against security limits and detect its dominant modality."""
    path = Path(zip_path)
    if not zipfile.is_zipfile(path):
        raise ZipValidationError("Uploaded file is not a valid .zip archive.")

    total_compressed = 0
    total_uncompressed = 0
    file_count = 0
    modality_counts: dict[str, int] = {"image": 0, "audio": 0, "video": 0, "array": 0, "tabular": 0}
    valid_entries: list[str] = []
    metadata_entries: list[str] = []
    warnings: list[str] = []

    with zipfile.ZipFile(path, "r") as zf:
        for info in zf.infolist():
            name = info.filename
            if info.is_dir() or is_ignored_zip_member(name):
                continue

            if not is_safe_zip_member_path(name):
                raise ZipValidationError(f"Unsafe path in archive: {name}")

            # Block Unix symlinks (external_attr upper 16 bits hold st_mode)
            unix_mode = (info.external_attr >> 16) & 0xFFFF
            if unix_mode and stat.S_ISLNK(unix_mode):
                raise ZipValidationError(f"Symbolic links are not allowed in archive: {name}")

            # Block password-protected / encrypted entries
            if info.flag_bits & 0x1:
                raise ZipValidationError(f"Encrypted archive entries are not supported: {name}")

            ext = Path(name).suffix.lower()
            if ext in NESTED_ARCHIVE_EXTENSIONS:
                raise ZipValidationError(f"Nested archives are not allowed: {name}")

            file_count += 1
            if file_count > max_files:
                raise ZipValidationError(f"Archive exceeds maximum allowed file count ({max_files}).")

            comp = max(0, int(info.compress_size))
            uncomp = max(0, int(info.file_size))
            if uncomp > max_entry_bytes:
                raise ZipValidationError(f"Archive entry exceeds per-file size limit: {name}")

            total_compressed += comp
            total_uncompressed += uncomp
            if total_uncompressed > max_uncompressed_bytes:
                raise ZipValidationError(
                    f"Archive uncompressed size exceeds limit ({max_uncompressed_bytes // (1024 * 1024)} MiB)."
                )

            if uncomp > 1024 * 1024:
                ratio = uncomp / max(comp, 1)
                allowed_ratio = max_text_ratio if ext in METADATA_TEXT_EXTENSIONS else max_ratio
                if ratio > allowed_ratio:
                    raise ZipValidationError(
                        f"Suspicious compression ratio ({ratio:.1f}:1) detected for entry: {name}"
                    )

            valid_entries.append(name)
            if ext in IMAGE_EXTENSIONS:
                modality_counts["image"] += 1
            elif ext in AUDIO_EXTENSIONS:
                modality_counts["audio"] += 1
            elif ext in VIDEO_EXTENSIONS:
                modality_counts["video"] += 1
            elif ext in {".npy", ".npz", ".parquet", ".h5"}:
                modality_counts["array"] += 1
            elif ext in METADATA_TEXT_EXTENSIONS:
                metadata_entries.append(name)
                if ext == ".csv":
                    modality_counts["tabular"] += 1

    if file_count == 0:
        raise ZipValidationError("Archive contains no usable files.")

    # Choose dominant non-metadata media modality when present.
    media_counts = {k: modality_counts[k] for k in ("image", "audio", "video", "array") if modality_counts[k] > 0}
    if len(media_counts) > 1:
        warnings.append(
            "Archive mixes multiple media types: "
            + ", ".join(f"{k} ({v})" for k, v in sorted(media_counts.items(), key=lambda x: -x[1]))
        )
    if media_counts:
        dominant_modality = max(media_counts.items(), key=lambda item: item[1])[0]
    elif modality_counts["tabular"] > 0:
        dominant_modality = "tabular"
    else:
        dominant_modality = "archive"

    return ZipInspectionResult(
        file_count=file_count,
        total_compressed_bytes=total_compressed,
        total_uncompressed_bytes=total_uncompressed,
        dominant_modality=dominant_modality,
        modality_counts={k: v for k, v in modality_counts.items() if v > 0},
        valid_entries=valid_entries,
        metadata_entries=metadata_entries,
        warnings=warnings,
    )


def infer_label_from_archive_path(member_path: str) -> str | None:
    """Extract folder-per-class label from paths like ``train/cats/001.jpg`` or ``dogs/002.wav``."""
    parts = [p for p in PurePosixPath(member_path.replace("\\", "/")).parts if p not in {"", "."}]
    if len(parts) < 2:
        return None
    parent = parts[-2].strip()
    generic_dirs = {"images", "imgs", "audio", "videos", "data", "files", "media", "raw", "samples"}
    if parent.lower() in generic_dirs:
        return None
    return parent
