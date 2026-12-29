"""Video & temporal multimodal dataset profiler using safe ffprobe subprocesses."""

from __future__ import annotations

from collections import Counter
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
from typing import Any
import zipfile

from constants import VIDEO_EXTENSIONS
from utils.zip_guard import infer_label_from_archive_path, inspect_zip_archive

MAX_PROFILED_VIDEOS = 200
FFPROBE_TIMEOUT_SECONDS = 15


def _parse_rate(rate_str: str | None) -> float | None:
    if not rate_str or rate_str in {"0/0", "N/A"}:
        return None
    if "/" in rate_str:
        num_s, den_s = rate_str.split("/", 1)
        try:
            den = float(den_s)
            return round(float(num_s) / den, 2) if den > 0 else None
        except ValueError:
            return None
    try:
        return round(float(rate_str), 2)
    except ValueError:
        return None


def _run_ffprobe_video(file_path: str | Path) -> dict[str, Any] | None:
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        return None
    try:
        proc = subprocess.run(
            [
                ffprobe,
                "-v", "error",
                "-print_format", "json",
                "-show_format",
                "-show_streams",
                str(file_path),
            ],
            capture_output=True,
            text=True,
            timeout=FFPROBE_TIMEOUT_SECONDS,
            env={"PATH": "/usr/bin:/bin:/usr/local/bin"},
            check=False,
        )
        if proc.returncode != 0 or not proc.stdout:
            return None
        return json.loads(proc.stdout)
    except Exception:
        return None


def _inspect_single_video(path: Path, name: str, member_path: str, label: str, size_bytes: int) -> dict[str, Any]:
    probe = _run_ffprobe_video(path)
    meta: dict[str, Any] = {}
    flags: list[str] = []

    if probe:
        streams = probe.get("streams") or []
        fmt = probe.get("format") or {}
        v_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
        a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)
        meta["has_audio"] = a_stream is not None
        if fmt.get("duration"):
            try:
                meta["duration_s"] = round(float(fmt["duration"]), 2)
            except (TypeError, ValueError):
                pass
        if fmt.get("bit_rate"):
            try:
                meta["bitrate_kbps"] = round(int(fmt["bit_rate"]) / 1000.0, 1)
            except (TypeError, ValueError):
                pass
        if v_stream:
            meta["codec"] = v_stream.get("codec_name")
            meta["pix_fmt"] = v_stream.get("pix_fmt")
            if v_stream.get("width"):
                meta["width"] = int(v_stream["width"])
            if v_stream.get("height"):
                meta["height"] = int(v_stream["height"])
            r_fps = _parse_rate(v_stream.get("r_frame_rate"))
            avg_fps = _parse_rate(v_stream.get("avg_frame_rate"))
            meta["fps"] = avg_fps or r_fps
            meta["vfr"] = bool(r_fps and avg_fps and abs(r_fps - avg_fps) > 1.0)
            if meta["vfr"]:
                flags.append("vfr")
            if not meta["has_audio"]:
                flags.append("no_audio")
        else:
            flags.append("no_video_stream")
    else:
        flags.append("unreadable")

    return {
        "asset_id": f"vid_{hashlib.sha256(member_path.encode('utf-8')).hexdigest()[:12]}",
        "name": name,
        "path": member_path,
        "modality": "video",
        "label": label,
        "size_bytes": size_bytes,
        "width": meta.get("width"),
        "height": meta.get("height"),
        "duration_s": meta.get("duration_s"),
        "fps": meta.get("fps"),
        "codec": meta.get("codec"),
        "flags": flags,
        "metadata": meta,
    }


def _build_video_summary(
    assets: list[dict[str, Any]],
    *,
    source_name: str,
    is_archive: bool,
    warnings: list[str],
) -> dict[str, Any]:
    durations = [a["duration_s"] for a in assets if isinstance(a.get("duration_s"), (int, float))]
    fps_vals = [a["fps"] for a in assets if isinstance(a.get("fps"), (int, float))]
    codecs = Counter(a["codec"] for a in assets if a.get("codec"))
    res_buckets = Counter(f"{a['width']}x{a['height']}" for a in assets if a.get("width") and a.get("height"))
    labels = Counter(a["label"] for a in assets if a.get("label"))
    vfr_count = sum(1 for a in assets if "vfr" in a.get("flags", []))
    no_audio_count = sum(1 for a in assets if "no_audio" in a.get("flags", []))
    corrupt_count = sum(1 for a in assets if "unreadable" in a.get("flags", []))

    if vfr_count > 0:
        warnings.append(f"{vfr_count} video(s) use variable frame rate (VFR) — normalize FPS before training.")
    if len(codecs) > 1:
        warnings.append("Mixed video codecs detected — standardize decoding with PyAV/decord.")
    if len(res_buckets) > 1:
        warnings.append("Mixed video resolutions detected — resize frames inside your DataLoader.")
    if corrupt_count > 0:
        warnings.append(f"{corrupt_count} video(s) could not be probed with ffprobe.")

    return {
        "modality": "video",
        "domain": "video",
        "problem_type": "video",
        "source_name": source_name,
        "is_archive": is_archive,
        "asset_count": len(assets),
        "rows": len(assets),
        "columns": 0,
        "total_duration_s": round(sum(durations), 2) if durations else 0.0,
        "duration_stats": {
            "min_s": min(durations) if durations else None,
            "max_s": max(durations) if durations else None,
            "avg_s": round(sum(durations) / len(durations), 2) if durations else None,
        },
        "avg_fps": round(sum(fps_vals) / len(fps_vals), 2) if fps_vals else None,
        "codecs": dict(codecs),
        "top_resolutions": dict(res_buckets.most_common(10)),
        "class_distribution": dict(labels.most_common(50)),
        "vfr_count": vfr_count,
        "no_audio_count": no_audio_count,
        "corrupt_count": corrupt_count,
        "suggested_models": ["VideoMAE", "TimeSformer", "YOLO + ByteTrack (detection/tracking)"],
        "warnings": warnings,
    }


def profile_video_file(path: str | Path, display_name: str | None = None) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    p = Path(path)
    name = display_name or p.name
    asset = _inspect_single_video(p, name, name, "unlabeled", p.stat().st_size if p.exists() else 0)
    summary = _build_video_summary([asset], source_name=name, is_archive=False, warnings=[])
    return summary, [asset]


def profile_video_zip(zip_path: str | Path, display_name: str | None = None) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    p = Path(zip_path)
    inspection = inspect_zip_archive(p)
    warnings = list(inspection.warnings)
    entries = [e for e in inspection.valid_entries if Path(e).suffix.lower() in VIDEO_EXTENSIONS]
    assets: list[dict[str, Any]] = []

    with zipfile.ZipFile(p, "r") as zf, tempfile.TemporaryDirectory(prefix="omnix_video_") as tmp_dir:
        for member in entries[:MAX_PROFILED_VIDEOS]:
            ext = Path(member).suffix.lower()
            info = zf.getinfo(member)
            if int(info.file_size) > 250 * 1024 * 1024:
                warnings.append(f"Skipped probing oversized video entry '{member}' ({info.file_size // (1024 * 1024)} MiB).")
                continue
            tmp_file = Path(tmp_dir) / f"clip{ext}"
            with zf.open(member, "r") as src, open(tmp_file, "wb") as dst:
                shutil.copyfileobj(src, dst)
            label = infer_label_from_archive_path(member) or "unlabeled"
            assets.append(_inspect_single_video(tmp_file, Path(member).name, member, label, int(info.file_size)))

    if len(entries) > MAX_PROFILED_VIDEOS:
        warnings.append(f"Profiled first {MAX_PROFILED_VIDEOS} of {len(entries)} videos for speed.")

    summary = _build_video_summary(
        assets,
        source_name=display_name or p.name,
        is_archive=True,
        warnings=warnings,
    )
    return summary, assets
