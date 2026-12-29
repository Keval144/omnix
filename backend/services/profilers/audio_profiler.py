"""Audio & speech dataset profiler using safe ffprobe subprocesses + WAV signal stats."""

from __future__ import annotations

from collections import Counter
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
from typing import Any
import wave
import zipfile

import numpy as np

from constants import AUDIO_EXTENSIONS
from utils.zip_guard import infer_label_from_archive_path, inspect_zip_archive

MAX_PROFILED_AUDIO = 500
FFPROBE_TIMEOUT_SECONDS = 10


def _run_ffprobe(file_path: str | Path) -> dict[str, Any] | None:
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
                "-select_streams", "a:0",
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


def _analyze_wav_signal(file_path: Path) -> dict[str, Any]:
    """Compute duration, RMS energy, peak dBFS, clipping, and silence hint for PCM WAV."""
    try:
        with wave.open(str(file_path), "rb") as wf:
            sample_rate = wf.getframerate()
            channels = wf.getnchannels()
            sample_width = wf.getsampwidth()
            n_frames = wf.getnframes()
            duration_s = round(n_frames / sample_rate, 3) if sample_rate > 0 else 0.0
            max_frames = min(n_frames, sample_rate * 30)  # cap at 30s for fast profiling
            raw = wf.readframes(max_frames)

        rms = peak = 0.0
        clipping_pct = 0.0
        silence_pct = 0.0
        if sample_width == 2 and raw:
            samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        elif sample_width == 1 and raw:
            samples = (np.frombuffer(raw, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
        else:
            samples = np.array([], dtype=np.float32)

        if samples.size > 0:
            rms = float(np.sqrt(np.mean(samples * samples)))
            peak = float(np.max(np.abs(samples)))
            clipping_pct = float(np.mean(np.abs(samples) >= 0.99) * 100.0)
            silence_pct = float(np.mean(np.abs(samples) < 0.005) * 100.0)

        return {
            "sample_rate": int(sample_rate),
            "channels": int(channels),
            "bit_depth": int(sample_width * 8),
            "duration_s": duration_s,
            "rms": round(rms, 5),
            "peak": round(peak, 5),
            "clipping_pct": round(clipping_pct, 2),
            "silence_pct": round(silence_pct, 2),
            "codec": "pcm",
        }
    except Exception:
        return {}


def _inspect_single_audio(path: Path, name: str, member_path: str, label: str, size_bytes: int) -> dict[str, Any]:
    meta: dict[str, Any] = {}
    if path.suffix.lower() == ".wav":
        meta.update(_analyze_wav_signal(path))

    probe = _run_ffprobe(path)
    if probe:
        streams = probe.get("streams") or []
        fmt = probe.get("format") or {}
        if streams:
            st = streams[0]
            meta.setdefault("codec", st.get("codec_name"))
            if st.get("sample_rate"):
                meta["sample_rate"] = int(st["sample_rate"])
            if st.get("channels"):
                meta["channels"] = int(st["channels"])
        if fmt.get("duration"):
            try:
                meta["duration_s"] = round(float(fmt["duration"]), 3)
            except (TypeError, ValueError):
                pass
        if fmt.get("bit_rate"):
            try:
                meta["bitrate_kbps"] = round(int(fmt["bit_rate"]) / 1000.0, 1)
            except (TypeError, ValueError):
                pass

    flags: list[str] = []
    if not meta or meta.get("duration_s") is None:
        flags.append("unreadable")
    if meta.get("clipping_pct", 0) >= 0.5:
        flags.append("clipping")
    if meta.get("silence_pct", 0) >= 90.0:
        flags.append("mostly_silent")

    return {
        "asset_id": f"aud_{hashlib.sha256(member_path.encode('utf-8')).hexdigest()[:12]}",
        "name": name,
        "path": member_path,
        "modality": "audio",
        "label": label,
        "size_bytes": size_bytes,
        "channels": meta.get("channels"),
        "duration_s": meta.get("duration_s"),
        "sample_rate": meta.get("sample_rate"),
        "codec": meta.get("codec"),
        "flags": flags,
        "metadata": meta,
    }


def _build_audio_summary(
    assets: list[dict[str, Any]],
    *,
    source_name: str,
    is_archive: bool,
    warnings: list[str],
) -> dict[str, Any]:
    durations = [a["duration_s"] for a in assets if isinstance(a.get("duration_s"), (int, float))]
    sample_rates = Counter(str(a["sample_rate"]) for a in assets if a.get("sample_rate"))
    channels = Counter(str(a["channels"]) for a in assets if a.get("channels"))
    labels = Counter(a["label"] for a in assets if a.get("label"))
    codecs = Counter(a["codec"] for a in assets if a.get("codec"))
    clipping_count = sum(1 for a in assets if "clipping" in a.get("flags", []))
    silent_count = sum(1 for a in assets if "mostly_silent" in a.get("flags", []))
    corrupt_count = sum(1 for a in assets if "unreadable" in a.get("flags", []))

    if len(sample_rates) > 1:
        warnings.append(
            "Mixed sample rates detected (" + ", ".join(f"{sr} Hz" for sr in sample_rates) + ") — resample to 16 kHz."
        )
    if len(channels) > 1:
        warnings.append("Mixed mono/stereo channels detected — convert consistently before extracting spectrograms.")
    if clipping_count > 0:
        warnings.append(f"{clipping_count} clip(s) show signal clipping (peak ≥ 0.99).")
    if silent_count > 0:
        warnings.append(f"{silent_count} clip(s) appear mostly silent (≥ 90% near-zero frames).")
    if corrupt_count > 0:
        warnings.append(f"{corrupt_count} audio file(s) could not be probed.")

    return {
        "modality": "audio",
        "domain": "audio",
        "problem_type": "audio",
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
        "sample_rates": dict(sample_rates),
        "channels": dict(channels),
        "codecs": dict(codecs),
        "class_distribution": dict(labels.most_common(50)),
        "clipping_count": clipping_count,
        "silent_count": silent_count,
        "corrupt_count": corrupt_count,
        "suggested_models": ["Whisper (ASR)", "AST / Wav2Vec2 (classification)", "torchaudio Mel-CNN"],
        "warnings": warnings,
    }


def profile_audio_file(path: str | Path, display_name: str | None = None) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    p = Path(path)
    name = display_name or p.name
    asset = _inspect_single_audio(p, name, name, "unlabeled", p.stat().st_size if p.exists() else 0)
    summary = _build_audio_summary([asset], source_name=name, is_archive=False, warnings=[])
    return summary, [asset]


def profile_audio_zip(zip_path: str | Path, display_name: str | None = None) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    p = Path(zip_path)
    inspection = inspect_zip_archive(p)
    warnings = list(inspection.warnings)
    entries = [e for e in inspection.valid_entries if Path(e).suffix.lower() in AUDIO_EXTENSIONS]
    assets: list[dict[str, Any]] = []

    with zipfile.ZipFile(p, "r") as zf, tempfile.TemporaryDirectory(prefix="omnix_audio_") as tmp_dir:
        for member in entries[:MAX_PROFILED_AUDIO]:
            ext = Path(member).suffix.lower()
            info = zf.getinfo(member)
            if int(info.file_size) > 100 * 1024 * 1024:
                warnings.append(f"Skipped probing oversized audio entry '{member}' ({info.file_size // (1024 * 1024)} MiB).")
                continue
            tmp_file = Path(tmp_dir) / f"clip{ext}"
            with zf.open(member, "r") as src, open(tmp_file, "wb") as dst:
                shutil.copyfileobj(src, dst)
            label = infer_label_from_archive_path(member) or "unlabeled"
            assets.append(_inspect_single_audio(tmp_file, Path(member).name, member, label, int(info.file_size)))

    if len(entries) > MAX_PROFILED_AUDIO:
        warnings.append(f"Profiled first {MAX_PROFILED_AUDIO} of {len(entries)} audio clips for speed.")

    summary = _build_audio_summary(
        assets,
        source_name=display_name or p.name,
        is_archive=True,
        warnings=warnings,
    )
    return summary, assets
