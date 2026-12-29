"""Image & computer-vision dataset profiler (single images and .zip bundles).

Uses fast pure-Python header parsing for PNG, JPEG, and WebP (and uses Pillow if installed)
so profiling runs safely with zero heavy native dependencies.
"""

from __future__ import annotations

from collections import Counter
import csv
import hashlib
import io
import json
from pathlib import Path
import struct
from typing import Any
import zipfile

from constants import IMAGE_EXTENSIONS
from utils.zip_guard import infer_label_from_archive_path, inspect_zip_archive

MAX_PROFILED_IMAGES = 10_000


def _parse_png_dimensions(data: bytes) -> tuple[int, int, int] | None:
    if len(data) < 26 or not data.startswith(b"\x89PNG\r\n\x1a\n"):
        return None
    if data[12:16] != b"IHDR":
        return None
    width, height = struct.unpack(">II", data[16:24])
    color_type = data[25]
    channels = {0: 1, 2: 3, 3: 3, 4: 2, 6: 4}.get(color_type, 3)
    return int(width), int(height), channels


def _parse_jpeg_dimensions(data: bytes) -> tuple[int, int, int] | None:
    if len(data) < 4 or not data.startswith(b"\xff\xd8"):
        return None
    idx = 2
    length = len(data)
    sof_markers = {
        0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF,
    }
    while idx < length - 9:
        if data[idx] != 0xFF:
            idx += 1
            continue
        while idx < length and data[idx] == 0xFF:
            idx += 1
        if idx >= length:
            break
        marker = data[idx]
        idx += 1
        if marker in {0xD8, 0xD9} or 0xD0 <= marker <= 0xD7:
            continue
        if idx + 2 > length:
            break
        seg_len = struct.unpack(">H", data[idx : idx + 2])[0]
        if seg_len < 2:
            break
        if marker in sof_markers and idx + 7 < length:
            height, width, channels = struct.unpack(">HHB", data[idx + 3 : idx + 8])
            return int(width), int(height), int(channels)
        idx += seg_len
    return None


def _parse_webp_dimensions(data: bytes) -> tuple[int, int, int] | None:
    if len(data) < 30 or data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        return None
    chunk = data[12:16]
    if chunk == b"VP8X" and len(data) >= 30:
        width = 1 + int.from_bytes(data[24:27], "little")
        height = 1 + int.from_bytes(data[27:30], "little")
        has_alpha = bool(data[20] & 0x10)
        return width, height, 4 if has_alpha else 3
    if chunk == b"VP8L" and len(data) >= 25:
        bits = int.from_bytes(data[21:25], "little")
        width = (bits & 0x3FFF) + 1
        height = ((bits >> 14) & 0x3FFF) + 1
        has_alpha = bool((bits >> 28) & 1)
        return width, height, 4 if has_alpha else 3
    if chunk == b"VP8 " and len(data) >= 30:
        width = int.from_bytes(data[26:28], "little") & 0x3FFF
        height = int.from_bytes(data[28:30], "little") & 0x3FFF
        return width, height, 3
    return None


def parse_image_metadata_bytes(data: bytes, ext: str) -> tuple[int | None, int | None, int | None, bool]:
    """Return (width, height, channels, is_corrupt)."""
    try:
        from PIL import Image  # type: ignore

        with Image.open(io.BytesIO(data)) as img:
            width, height = img.size
            channels = len(img.getbands()) if img.getbands() else 3
            return int(width), int(height), int(channels), False
    except ImportError:
        pass
    except Exception:
        return None, None, None, True

    ext_l = ext.lower()
    parsed = None
    if ext_l == ".png":
        parsed = _parse_png_dimensions(data)
    elif ext_l in {".jpg", ".jpeg"}:
        parsed = _parse_jpeg_dimensions(data)
    elif ext_l == ".webp":
        parsed = _parse_webp_dimensions(data)

    if parsed is None:
        return None, None, None, True
    w, h, c = parsed
    if w <= 0 or h <= 0:
        return None, None, None, True
    return w, h, c, False


def _load_archive_labels(zf: zipfile.ZipFile, metadata_entries: list[str]) -> dict[str, str]:
    """Load optional filename -> label mappings from labels.csv or COCO JSON inside the zip."""
    mapping: dict[str, str] = {}
    for entry in metadata_entries:
        lower_name = Path(entry).name.lower()
        try:
            if zf.getinfo(entry).file_size > 5 * 1024 * 1024:
                continue
            raw = zf.read(entry)
            if lower_name.endswith(".csv") and any(k in lower_name for k in ("label", "train", "meta", "class", "annot")):
                text = raw.decode("utf-8", errors="replace")
                reader = csv.DictReader(io.StringIO(text))
                fields = [f.lower() for f in (reader.fieldnames or [])]
                file_col = next((c for c in (reader.fieldnames or []) if c.lower() in {"filename", "file", "image", "img", "path", "id"}), None)
                label_col = next((c for c in (reader.fieldnames or []) if c.lower() in {"label", "class", "category", "target"}), None)
                if file_col and label_col and fields:
                    for row in reader:
                        k = Path(str(row.get(file_col) or "")).name
                        v = str(row.get(label_col) or "").strip()
                        if k and v:
                            mapping[k] = v
            elif lower_name.endswith(".json") and "annot" in lower_name:
                payload = json.loads(raw.decode("utf-8", errors="replace"))
                if isinstance(payload, dict) and {"images", "categories", "annotations"} <= payload.keys():
                    cats = {c["id"]: str(c["name"]) for c in payload.get("categories", []) if "id" in c and "name" in c}
                    imgs = {im["id"]: Path(str(im["file_name"])).name for im in payload.get("images", []) if "id" in im and "file_name" in im}
                    for ann in payload.get("annotations", []):
                        im_name = imgs.get(ann.get("image_id"))
                        cat_name = cats.get(ann.get("category_id"))
                        if im_name and cat_name and im_name not in mapping:
                            mapping[im_name] = cat_name
        except Exception:
            continue
    return mapping


def _build_image_summary(
    assets: list[dict[str, Any]],
    *,
    source_name: str,
    is_archive: bool,
    warnings: list[str],
) -> dict[str, Any]:
    widths = [a["width"] for a in assets if a.get("width")]
    heights = [a["height"] for a in assets if a.get("height")]
    labels = Counter(a["label"] for a in assets if a.get("label"))
    formats = Counter(Path(a["name"]).suffix.lower().lstrip(".") for a in assets)
    color_modes = Counter(
        {1: "L (1ch)", 2: "LA (2ch)", 3: "RGB (3ch)", 4: "RGBA (4ch)"}.get(a.get("channels"), f"{a.get('channels')}ch")
        for a in assets
        if a.get("channels") is not None
    )
    split_counts: Counter[str] = Counter()
    hash_splits: dict[str, set[str]] = {}
    for a in assets:
        parts = [p.lower() for p in str(a.get("path") or "").replace("\\", "/").split("/") if p]
        sp = next((p for p in parts[:-1] if p in {"train", "val", "valid", "validation", "test"}), "unsplit")
        if sp in {"valid", "validation"}:
            sp = "val"
        split_counts[sp] += 1
        sha = (a.get("metadata") or {}).get("sha256_short")
        if sha:
            hash_splits.setdefault(str(sha), set()).add(sp)
    cross_split_dups = sum(1 for sps in hash_splits.values() if len(sps) > 1 and "unsplit" not in sps)
    corrupt_count = sum(1 for a in assets if "corrupt" in a.get("flags", []))
    duplicate_count = sum(1 for a in assets if "duplicate" in a.get("flags", []))

    res_buckets = Counter(f"{a['width']}x{a['height']}" for a in assets if a.get("width") and a.get("height"))
    aspect_ratios = [round(a["width"] / a["height"], 2) for a in assets if a.get("width") and a.get("height")]

    if corrupt_count > 0:
        warnings.append(f"Detected {corrupt_count} corrupt or unreadable image file(s).")
    if cross_split_dups > 0:
        warnings.append(f"Cross-split leakage: {cross_split_dups} exact duplicate image(s) appear in multiple splits!")
    elif duplicate_count > 0:
        warnings.append(f"Detected {duplicate_count} exact duplicate image(s) (potential train/val leakage).")
    if len(labels) >= 2:
        counts = list(labels.values())
        if max(counts) / max(min(counts), 1) >= 3:
            warnings.append("Strong class imbalance detected (largest class is ≥3× smallest class).")
    if len(res_buckets) > 1:
        warnings.append(f"Mixed image resolutions found ({len(res_buckets)} distinct sizes) — resize during preprocessing.")

    return {
        "modality": "image",
        "domain": "computer_vision",
        "problem_type": "computer_vision",
        "source_name": source_name,
        "is_archive": is_archive,
        "asset_count": len(assets),
        "rows": len(assets),
        "columns": 0,
        "class_distribution": dict(labels.most_common(50)),
        "split_distribution": dict(split_counts),
        "color_modes": dict(color_modes),
        "formats": dict(formats),
        "corrupt_count": corrupt_count,
        "duplicate_count": duplicate_count,
        "cross_split_duplicate_count": cross_split_dups,
        "top_resolutions": dict(res_buckets.most_common(10)),
        "resolution_stats": {
            "min_width": min(widths) if widths else None,
            "max_width": max(widths) if widths else None,
            "avg_width": round(sum(widths) / len(widths), 1) if widths else None,
            "min_height": min(heights) if heights else None,
            "max_height": max(heights) if heights else None,
            "avg_height": round(sum(heights) / len(heights), 1) if heights else None,
            "avg_aspect_ratio": round(sum(aspect_ratios) / len(aspect_ratios), 2) if aspect_ratios else None,
        },
        "recommended_input_size": 224 if (widths and max(widths) >= 160) else 128,
        "suggested_models": ["timm/convnext_tiny", "torchvision/resnet18", "timm/vit_base_patch16_224"],
        "warnings": warnings,
    }


def profile_image_file(path: str | Path, display_name: str | None = None) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    p = Path(path)
    name = display_name or p.name
    data = p.read_bytes()
    w, h, c, is_corrupt = parse_image_metadata_bytes(data, p.suffix)
    digest = hashlib.sha256(data).hexdigest()[:16]
    flags = ["corrupt"] if is_corrupt else []
    asset = {
        "asset_id": digest,
        "name": name,
        "path": name,
        "modality": "image",
        "label": "unlabeled",
        "size_bytes": len(data),
        "width": w,
        "height": h,
        "channels": c,
        "flags": flags,
        "metadata": {"sha256_short": digest},
    }
    summary = _build_image_summary([asset], source_name=name, is_archive=False, warnings=[])
    return summary, [asset]


def profile_image_zip(zip_path: str | Path, display_name: str | None = None) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    p = Path(zip_path)
    inspection = inspect_zip_archive(p)
    warnings = list(inspection.warnings)
    seen_hashes: dict[str, str] = {}
    assets: list[dict[str, Any]] = []

    with zipfile.ZipFile(p, "r") as zf:
        label_map = _load_archive_labels(zf, inspection.metadata_entries)
        image_entries = [e for e in inspection.valid_entries if Path(e).suffix.lower() in IMAGE_EXTENSIONS]
        for idx, member in enumerate(image_entries[:MAX_PROFILED_IMAGES]):
            ext = Path(member).suffix.lower()
            info = zf.getinfo(member)
            data = zf.read(member)
            w, h, c, is_corrupt = parse_image_metadata_bytes(data, ext)
            digest = hashlib.sha256(data).hexdigest()[:16]

            flags: list[str] = []
            if is_corrupt:
                flags.append("corrupt")
            if digest in seen_hashes:
                flags.append("duplicate")
            else:
                seen_hashes[digest] = member

            base_name = Path(member).name
            label = label_map.get(base_name) or infer_label_from_archive_path(member) or "unlabeled"
            assets.append(
                {
                    "asset_id": f"img_{idx}_{digest[:8]}",
                    "name": base_name,
                    "path": member,
                    "modality": "image",
                    "label": label,
                    "size_bytes": int(info.file_size),
                    "width": w,
                    "height": h,
                    "channels": c,
                    "flags": flags,
                    "metadata": {"sha256_short": digest},
                }
            )

    summary = _build_image_summary(
        assets,
        source_name=display_name or p.name,
        is_archive=True,
        warnings=warnings,
    )
    return summary, assets
