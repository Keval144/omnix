"""Pro-level Deep ML Exploratory Data Analysis (EDA) service for non-tabular datasets.

Produces genuinely distinct, modality-native diagnostics for Computer Vision (image),
Audio/Speech, Video/Temporal, and Array/Tensor datasets — including split-vs-class
integrity matrices, cross-split duplicate leakage audits, resolution/aspect-ratio/channel
distributions, audio padding-waste & signal health, video VFR & sampling plans, VRAM
budgets, architecture trade-off cards, AI-enriched executive briefs (RAG-grounded),
interactive Deep ML quiz items, and formula glossary.
"""

from __future__ import annotations

from collections import Counter, defaultdict
import json
import logging
import math
from pathlib import Path
from typing import Any

from config import get_settings
from llm.iflow_client import IFlowClient
from services.rag_service import retrieve_ml_context

logger = logging.getLogger(__name__)


def _infer_split_from_path(raw_path: str) -> str:
    parts = [p.lower() for p in raw_path.replace("\\", "/").split("/") if p]
    for part in parts[:-1]:
        if part in {"train", "training"}:
            return "train"
        if part in {"val", "valid", "validation", "dev"}:
            return "val"
        if part in {"test", "testing", "eval"}:
            return "test"
    return "unsplit"


def _percentile(sorted_vals: list[float], pct: float) -> float | None:
    if not sorted_vals:
        return None
    if len(sorted_vals) == 1:
        return round(float(sorted_vals[0]), 2)
    idx = (pct / 100.0) * (len(sorted_vals) - 1)
    lo = int(math.floor(idx))
    hi = min(len(sorted_vals) - 1, lo + 1)
    frac = idx - lo
    return round(float(sorted_vals[lo] * (1 - frac) + sorted_vals[hi] * frac), 2)


def _bucket_counts(items: list[tuple[str, bool]]) -> list[dict[str, Any]]:
    counts = Counter(label for label, matched in items if matched)
    return [{"bucket": k, "count": int(v)} for k, v in counts.items()]


def _compute_cross_split_duplicates(assets: list[dict[str, Any]]) -> dict[str, Any]:
    hash_to_splits: dict[str, set[str]] = defaultdict(set)
    hash_to_paths: dict[str, list[str]] = defaultdict(list)
    for asset in assets:
        meta = asset.get("metadata") if isinstance(asset.get("metadata"), dict) else {}
        sha = str(meta.get("sha256_short") or "").strip()
        if not sha:
            continue
        split = _infer_split_from_path(str(asset.get("path") or ""))
        hash_to_splits[sha].add(split)
        if len(hash_to_paths[sha]) < 4:
            hash_to_paths[sha].append(str(asset.get("path") or asset.get("name") or ""))

    within_split = 0
    cross_split = 0
    examples: list[dict[str, Any]] = []
    for sha, paths in hash_to_paths.items():
        if len(paths) < 2:
            continue
        splits = hash_to_splits[sha]
        if len(splits) > 1 and "unsplit" not in splits:
            cross_split += 1
            if len(examples) < 5:
                examples.append({"sha256": sha, "splits": sorted(splits), "paths": paths[:3]})
        else:
            within_split += 1

    return {
        "within_split_groups": within_split,
        "cross_split_groups": cross_split,
        "examples": examples,
    }


def _compute_image_deep_metrics(summary: dict[str, Any], assets: list[dict[str, Any]]) -> dict[str, Any]:
    split_counts: Counter[str] = Counter()
    split_class: dict[str, Counter[str]] = defaultdict(Counter)
    res_buckets: Counter[str] = Counter()
    ar_buckets: Counter[str] = Counter()
    channel_counts: Counter[str] = Counter()
    format_counts: Counter[str] = Counter()
    sizes_kb: list[float] = []
    widths: list[int] = []
    heights: list[int] = []

    tiny_files = 0
    for asset in assets:
        path = str(asset.get("path") or asset.get("name") or "")
        split = _infer_split_from_path(path)
        label = str(asset.get("label") or "unlabeled")
        split_counts[split] += 1
        split_class[split][label] += 1

        size_b = int(asset.get("size_bytes") or 0)
        if size_b > 0:
            kb = size_b / 1024.0
            sizes_kb.append(kb)
            if kb < 2.0:
                tiny_files += 1

        ext = Path(str(asset.get("name") or path)).suffix.lower().lstrip(".") or "unknown"
        format_counts[ext] += 1

        ch = asset.get("channels")
        if ch == 1:
            channel_counts["1ch (Grayscale)"] += 1
        elif ch == 3:
            channel_counts["3ch (RGB)"] += 1
        elif ch == 4:
            channel_counts["4ch (RGBA/Alpha)"] += 1
        elif ch is not None:
            channel_counts[f"{ch}ch"] += 1

        w, h = asset.get("width"), asset.get("height")
        if isinstance(w, int) and isinstance(h, int) and w > 0 and h > 0:
            widths.append(w)
            heights.append(h)
            max_side = max(w, h)
            if max_side < 128:
                res_buckets["< 128 px"] += 1
            elif max_side < 256:
                res_buckets["128–255 px"] += 1
            elif max_side < 512:
                res_buckets["256–511 px"] += 1
            elif max_side < 1024:
                res_buckets["512–1023 px"] += 1
            else:
                res_buckets["≥ 1024 px"] += 1

            ar = w / h
            if ar < 0.8:
                ar_buckets["Portrait (<0.8)"] += 1
            elif ar <= 1.25:
                ar_buckets["Square (0.8–1.25)"] += 1
            elif ar <= 2.0:
                ar_buckets["Landscape (1.25–2.0)"] += 1
            else:
                ar_buckets["Wide (>2.0)"] += 1

    sizes_kb.sort()
    dup_audit = _compute_cross_split_duplicates(assets)
    rec_size = int(summary.get("recommended_input_size") or 224)
    # Rough training batch-32 float32+activation VRAM estimate in MB
    est_batch32_vram_mb = round((32 * 3 * rec_size * rec_size * 4 * 10) / (1024 * 1024), 1)
    est_batch16_amp_vram_mb = round(est_batch32_vram_mb * 0.28, 1)

    res_order = ["< 128 px", "128–255 px", "256–511 px", "512–1023 px", "≥ 1024 px"]
    ar_order = ["Portrait (<0.8)", "Square (0.8–1.25)", "Landscape (1.25–2.0)", "Wide (>2.0)"]

    wide_or_tall = ar_buckets["Portrait (<0.8)"] + ar_buckets["Wide (>2.0)"]
    total_dim = max(1, len(widths))
    extreme_ar_pct = round((wide_or_tall / total_dim) * 100, 1)

    resize_advice = (
        "Use letterbox/pad-to-square before resizing — extreme aspect ratios can distort or crop off target objects."
        if extreme_ar_pct >= 25
        else f"Use RandomResizedCrop({rec_size}, scale=(0.75, 1.0)) on train and Resize({int(rec_size * 1.14)}) → CenterCrop({rec_size}) on val."
    )

    return {
        "split_distribution": dict(split_counts),
        "split_class_matrix": {sp: dict(cnt.most_common(20)) for sp, cnt in sorted(split_class.items())},
        "resolution_buckets": [{"label": k, "count": int(res_buckets.get(k, 0))} for k in res_order],
        "aspect_ratio_buckets": [{"label": k, "count": int(ar_buckets.get(k, 0))} for k in ar_order],
        "channel_modes": dict(channel_counts),
        "formats": dict(format_counts or summary.get("formats") or {}),
        "file_size_stats_kb": {
            "min": _percentile(sizes_kb, 0),
            "p10": _percentile(sizes_kb, 10),
            "median": _percentile(sizes_kb, 50),
            "p95": _percentile(sizes_kb, 95),
            "max": _percentile(sizes_kb, 100),
            "tiny_count": tiny_files,
        },
        "resolution_stats": summary.get("resolution_stats") or {
            "min_width": min(widths) if widths else None,
            "max_width": max(widths) if widths else None,
            "avg_width": round(sum(widths) / len(widths), 1) if widths else None,
            "min_height": min(heights) if heights else None,
            "max_height": max(heights) if heights else None,
            "avg_height": round(sum(heights) / len(heights), 1) if heights else None,
        },
        "recommended_input_size": rec_size,
        "extreme_aspect_ratio_pct": extreme_ar_pct,
        "duplicate_audit": dup_audit,
        "compute_estimate": {
            "batch32_fp32_vram_mb": est_batch32_vram_mb,
            "batch16_amp_vram_mb": est_batch16_amp_vram_mb,
            "recommended_device": "GPU (T4 16GB / Colab free tier)" if len(assets) >= 150 else "CPU feasible for quick baseline; GPU recommended",
        },
        "resize_advice": resize_advice,
    }


def _compute_audio_deep_metrics(summary: dict[str, Any], assets: list[dict[str, Any]]) -> dict[str, Any]:
    durs = sorted(float(a["duration_s"]) for a in assets if isinstance(a.get("duration_s"), (int, float)))
    dur_buckets: Counter[str] = Counter()
    for d in durs:
        if d < 1.0:
            dur_buckets["< 1s"] += 1
        elif d < 3.0:
            dur_buckets["1–3s"] += 1
        elif d < 6.0:
            dur_buckets["3–6s"] += 1
        elif d < 15.0:
            dur_buckets["6–15s"] += 1
        else:
            dur_buckets["≥ 15s"] += 1

    max_d = durs[-1] if durs else 0.0
    avg_d = (sum(durs) / len(durs)) if durs else 0.0
    padding_waste_pct = round(((max_d - avg_d) / max_d) * 100, 1) if max_d > 0 else 0.0
    p95_d = _percentile(durs, 95) or 5.0
    order = ["< 1s", "1–3s", "3–6s", "6–15s", "≥ 15s"]

    return {
        "duration_buckets": [{"label": k, "count": int(dur_buckets.get(k, 0))} for k in order],
        "duration_percentiles_s": {
            "min": _percentile(durs, 0),
            "p50": _percentile(durs, 50),
            "p95": p95_d,
            "max": _percentile(durs, 100),
        },
        "padding_waste_pct": padding_waste_pct,
        "recommended_max_sec": round(min(max(p95_d, 2.0), 15.0), 1),
        "recommended_sample_rate": 16000,
        "sample_rates": summary.get("sample_rates") or {},
        "channels": summary.get("channels") or {},
        "codecs": summary.get("codecs") or {},
        "clipping_count": int(summary.get("clipping_count") or 0),
        "silent_count": int(summary.get("silent_count") or 0),
        "corrupt_count": int(summary.get("corrupt_count") or 0),
    }


def _compute_video_deep_metrics(summary: dict[str, Any], assets: list[dict[str, Any]]) -> dict[str, Any]:
    durs = sorted(float(a["duration_s"]) for a in assets if isinstance(a.get("duration_s"), (int, float)))
    fps_vals = [float(a["fps"]) for a in assets if isinstance(a.get("fps"), (int, float))]
    fps_buckets: Counter[str] = Counter()
    for fps in fps_vals:
        if fps < 15:
            fps_buckets["< 15 fps"] += 1
        elif fps < 28:
            fps_buckets["15–27 fps"] += 1
        elif fps <= 32:
            fps_buckets["28–32 fps"] += 1
        else:
            fps_buckets["> 32 fps"] += 1

    order = ["< 15 fps", "15–27 fps", "28–32 fps", "> 32 fps"]
    return {
        "fps_buckets": [{"label": k, "count": int(fps_buckets.get(k, 0))} for k in order],
        "duration_percentiles_s": {
            "min": _percentile(durs, 0),
            "p50": _percentile(durs, 50),
            "p95": _percentile(durs, 95),
            "max": _percentile(durs, 100),
        },
        "codecs": summary.get("codecs") or {},
        "top_resolutions": summary.get("top_resolutions") or {},
        "avg_fps": summary.get("avg_fps"),
        "vfr_count": int(summary.get("vfr_count") or 0),
        "no_audio_count": int(summary.get("no_audio_count") or 0),
        "frame_sampling_plan": {
            "num_frames_per_clip": 8 if len(assets) < 200 else 16,
            "img_size": 224,
            "grad_accum_steps": 4,
            "decoder": "decord / PyAV (sparse seek — never decode entire clips into RAM)",
        },
    }


def _compute_array_deep_metrics(summary: dict[str, Any]) -> dict[str, Any]:
    arrays = summary.get("arrays") or []
    fp16_risk = []
    for arr in arrays:
        mx = arr.get("max")
        mn = arr.get("min")
        if (isinstance(mx, (int, float)) and abs(mx) > 1e4) or (isinstance(mn, (int, float)) and abs(mn) > 1e4):
            fp16_risk.append(arr.get("name"))
    return {
        "arrays": arrays,
        "dtype_summary": summary.get("dtype_summary") or {},
        "estimated_vram_mb": summary.get("estimated_vram_mb"),
        "fp16_overflow_risk": fp16_risk,
        "advisor": summary.get("advisor"),
    }


def _build_complex_insights(
    modality: str,
    summary: dict[str, Any],
    modality_metrics: dict[str, Any],
    class_dist: dict[str, int],
    total_assets: int,
) -> list[dict[str, str]]:
    insights: list[dict[str, str]] = []

    if len(class_dist) >= 2:
        vals = [int(v) for v in class_dist.values() if int(v) > 0]
        if vals:
            ratio = max(vals) / max(min(vals), 1)
            if ratio >= 2.5:
                insights.append({
                    "severity": "warn",
                    "title": f"Class imbalance detected ({ratio:.1f}:1 ratio)",
                    "detail": "Raw accuracy will mask weak recall on minority classes.",
                    "action": "Use WeightedRandomSampler or class-weighted CrossEntropyLoss and track Macro-F1 / PR-AUC.",
                })
            else:
                insights.append({
                    "severity": "ok",
                    "title": f"Balanced classes ({ratio:.2f}:1 ratio across {len(class_dist)} labels)",
                    "detail": "Class representation is well balanced; Accuracy and Macro-F1 will align closely.",
                    "action": "Still report per-class precision/recall and confusion matrix to spot asymmetric errors.",
                })

    corrupt = int(summary.get("corrupt_count") or 0)
    if corrupt > 0:
        insights.append({
            "severity": "warn",
            "title": f"{corrupt} corrupt or unreadable file(s) detected",
            "detail": "Unreadable assets will crash PyTorch DataLoader workers mid-epoch.",
            "action": "Quarantine or skip corrupt paths during dataset indexing before starting training.",
        })

    if modality == "image":
        dup_audit = modality_metrics.get("duplicate_audit") or {}
        cross_dups = int(dup_audit.get("cross_split_groups") or 0)
        within_dups = int(dup_audit.get("within_split_groups") or 0)
        if cross_dups > 0:
            insights.append({
                "severity": "warn",
                "title": f"CRITICAL: {cross_dups} cross-split duplicate group(s) (train/val leakage!)",
                "detail": "Identical images exist across train and val splits, inflating validation metrics artificially.",
                "action": "Deduplicate by SHA-256 and perceptual hash (pHash) BEFORE splitting into train/val/test.",
            })
        elif within_dups > 0:
            insights.append({
                "severity": "info",
                "title": f"{within_dups} within-split duplicate image group(s)",
                "detail": "Repeated images overweight specific samples during gradient updates.",
                "action": "Deduplicate or verify duplicates are intentional rare-class oversampling.",
            })
        modes = modality_metrics.get("channel_modes") or {}
        if len(modes) > 1 or any("4ch" in m or "1ch" in m for m in modes):
            insights.append({
                "severity": "warn",
                "title": f"Mixed or non-RGB color modes: {', '.join(modes.keys())}",
                "detail": "Alpha (RGBA) or grayscale (L) images cause tensor channel mismatch crashes in pretrained CNNs/ViTs.",
                "action": "Always call ImageOps.exif_transpose(img).convert('RGB') inside your Dataset loader.",
            })
        if total_assets < 500:
            insights.append({
                "severity": "info",
                "title": f"Small vision dataset ({total_assets} images) — overfitting risk",
                "detail": "Training deep CNNs/ViTs from scratch will memorize backgrounds quickly.",
                "action": "Use two-stage transfer learning (frozen head warmup → low-LR unfreeze), TrivialAugment/ColorJitter, and label_smoothing=0.05–0.1.",
            })
        ext_ar = float(modality_metrics.get("extreme_aspect_ratio_pct") or 0)
        if ext_ar >= 25:
            insights.append({
                "severity": "info",
                "title": f"{ext_ar}% of images have non-square aspect ratios",
                "detail": "Aggressive square resizing distorts geometry and can clip edge objects.",
                "action": modality_metrics.get("resize_advice", "Consider letterbox padding to square."),
            })
        tiny = int((modality_metrics.get("file_size_stats_kb") or {}).get("tiny_count") or 0)
        if tiny > 0:
            insights.append({
                "severity": "warn",
                "title": f"{tiny} suspiciously tiny file(s) (< 2 KB)",
                "detail": "Tiny files are often blank thumbnails, broken downloads, or HTML error pages.",
                "action": "Inspect and filter tiny files before training.",
            })

    elif modality == "audio":
        if len(modality_metrics.get("sample_rates") or {}) > 1:
            insights.append({
                "severity": "warn",
                "title": "Mixed sample rates across audio clips",
                "detail": "Feeding 44.1 kHz and 16 kHz audio into the same MelSpectrogram shifts pitch and frequency bins.",
                "action": "Resample all clips to 16 kHz mono inside torchaudio before feature extraction.",
            })
        if int(modality_metrics.get("clipping_count") or 0) > 0:
            insights.append({
                "severity": "warn",
                "title": f"{modality_metrics['clipping_count']} clipped audio clip(s)",
                "detail": "Signal saturation (peak ≥ 0.99) introduces harsh harmonic distortion.",
                "action": "Audit clipped samples and normalize loudness safely.",
            })
        waste = float(modality_metrics.get("padding_waste_pct") or 0)
        if waste >= 50:
            insights.append({
                "severity": "info",
                "title": f"High padding waste ({waste}% if padded to max duration)",
                "detail": "A few long clips force excessive zero-padding across short clips, slowing GPU training.",
                "action": f"Crop/pad to p95 duration ({modality_metrics.get('recommended_max_sec', 5.0)}s) with random crop on train and sliding-window pooling on val.",
            })

    elif modality == "video":
        if int(modality_metrics.get("vfr_count") or 0) > 0:
            insights.append({
                "severity": "warn",
                "title": f"{modality_metrics['vfr_count']} Variable Frame Rate (VFR) video(s)",
                "detail": "VFR videos distort temporal pacing for action recognition and optical flow.",
                "action": "Transcode VFR clips to constant frame rate (CFR) with ffmpeg or decode via timestamp sampling.",
            })
        if int(modality_metrics.get("no_audio_count") or 0) > 0:
            insights.append({
                "severity": "info",
                "title": f"{modality_metrics['no_audio_count']} video(s) have no audio stream",
                "detail": "Multimodal audio-visual models must handle missing audio gracefully.",
                "action": "Mask missing audio streams or fall back to vision-only features.",
            })

    elif modality == "array":
        fp16_risk = modality_metrics.get("fp16_overflow_risk") or []
        if fp16_risk:
            insights.append({
                "severity": "warn",
                "title": f"fp16 overflow risk in {', '.join(fp16_risk[:3])} (|x| > 1e4)",
                "detail": "Large magnitudes overflow float16 AMP and trigger NaN losses.",
                "action": "Standardize/clip features on the train split or use bfloat16 AMP.",
            })

    for w in (summary.get("warnings") or [])[:4]:
        if not any(w[:24].lower() in i["title"].lower() for i in insights):
            insights.append({
                "severity": "info",
                "title": w[:90],
                "detail": w,
                "action": "Address inside your preprocessing pipeline before training.",
            })

    if not insights:
        insights.append({
            "severity": "ok",
            "title": "Dataset passed automated deep ML integrity checks",
            "detail": "No corruption, leakage, or format mismatch flags were raised.",
            "action": "Proceed to baseline transfer learning and inspect top-loss errors + Grad-CAM.",
        })

    return insights


def _build_complex_decisions_and_models(
    modality: str,
    summary: dict[str, Any],
    modality_metrics: dict[str, Any],
    total_assets: int,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    if modality == "image":
        rec_size = modality_metrics.get("recommended_input_size", 224)
        splits = modality_metrics.get("split_distribution") or {}
        has_splits = "train" in splits and ("val" in splits or "test" in splits)
        decisions = [
            {
                "topic": "Validation Split Strategy",
                "choice": "Existing train/val folders + SHA-256 leak check" if has_splits else "Stratified 80/20 split + duplicate grouping",
                "why": "Preserves benchmark comparability when official folders exist while blocking memorized duplicates.",
                "where": "Before constructing PyTorch DataLoaders.",
                "pros": ["Leak-free evaluation", "Reproducible seed"],
                "cons": ["Needs pHash for resized near-duplicates"],
            },
            {
                "topic": "Backbone & Fine-Tuning",
                "choice": "Two-stage transfer learning (freeze head → differential LR)",
                "why": f"With {total_assets:,} images, freezing pretrained layers briefly prevents catastrophic forgetting of low-level edges/textures.",
                "where": "Stage 1 (2–3 epochs head warmup @ 1e-3), Stage 2 (backbone @ 3e-5, head @ 3e-4).",
                "pros": ["Huge accuracy boost on small data", "Fast convergence"],
                "cons": ["Two optimizer phases to configure"],
            },
            {
                "topic": "Resolution & Augmentation",
                "choice": f"{rec_size}px + RandomResizedCrop, Flip, ColorJitter, RandomErasing",
                "why": modality_metrics.get("resize_advice", "Matches pretrained ImageNet normalization cleanly."),
                "where": "Train transforms only — validation must stay deterministic.",
                "pros": ["Strong regularization", "Handles lighting/scale shift"],
                "cons": ["Avoid horizontal flip if orientation changes label"],
            },
            {
                "topic": "Precision & Calibration",
                "choice": "Device-safe AMP (bf16/fp16) + label_smoothing=0.05",
                "why": "Cuts GPU VRAM nearly in half and reduces overconfident softmax errors.",
                "where": "Inside PyTorch training loop with grad clipping (1.0).",
                "pros": ["Faster epochs", "Better calibrated probabilities"],
                "cons": ["Run full evaluation in fp32 for exact logits"],
            },
        ]
        models = [
            {
                "name": "timm/convnext_tiny (Recommended)",
                "when_to_use": "Modern CNN baseline that beats ResNet on most classification tasks with strong small-data generalization.",
                "pros": ["Top accuracy/VRAM ratio", "Stable fine-tuning"],
                "cons": ["Slightly slower than ResNet-18 on CPU"],
            },
            {
                "name": "torchvision/resnet18 (Fast Baseline)",
                "when_to_use": "Rapid sanity-check pipeline, CPU debugging, or datasets < 300 images.",
                "pros": ["Zero extra dependencies", "Lightning fast"],
                "cons": ["Lower ceiling than ConvNeXt/ViT"],
            },
            {
                "name": "timm/vit_base_patch16_224 / EVA-02",
                "when_to_use": "Best ceiling when you have > 1,000 images or strong augmentation + GPU.",
                "pros": ["Global attention captures context", "Strong transfer features"],
                "cons": ["Higher VRAM & easier to overfit tiny sets"],
            },
        ]
        return decisions, models

    if modality == "audio":
        decisions = [
            {
                "topic": "Representation",
                "choice": "16 kHz Mono Log-Mel Spectrogram (64–128 mels)",
                "why": "Matches human/AST perception and works directly with pretrained 2D CNNs.",
                "where": "Computed lazily inside Dataset or cached as float16 tensors.",
                "pros": ["Compact", "SpecAugment compatible"],
                "cons": ["Drops fine phase cues needed for some forensic tasks"],
            },
            {
                "topic": "Split Safety",
                "choice": "StratifiedGroupKFold by speaker/session",
                "why": "Random utterance splits let models recognize microphone/speaker ID instead of the target sound.",
                "where": "Dataset splitting step before fitting any normalizer.",
                "pros": ["Honest real-world generalization"],
                "cons": ["Requires speaker/source metadata"],
            },
        ]
        models = [
            {"name": "Log-Mel + ConvNeXt / ResNet18", "when_to_use": "Fast sound/tag classification baseline.", "pros": ["Simple & robust", "Easy ONNX export"], "cons": ["Less strong than AST on long context"]},
            {"name": "Audio Spectrogram Transformer (AST)", "when_to_use": "Top accuracy for general audio tagging & classification.", "pros": ["Pretrained on AudioSet"], "cons": ["Needs GPU & careful LR warmup"]},
            {"name": "Whisper / Wav2Vec2 (+ LoRA)", "when_to_use": "Speech recognition, keyword spotting, or prosody.", "pros": ["SOTA speech representations"], "cons": ["Higher VRAM footprint"]},
        ]
        return decisions, models

    if modality == "video":
        decisions = [
            {
                "topic": "Decoding & Memory",
                "choice": "Sparse clip sampling (8–16 frames via decord/PyAV)",
                "why": "Loading raw decoded videos into RAM causes instant OOM.",
                "where": "Inside PyTorch Dataset __getitem__.",
                "pros": ["Constant RAM usage", "Fast epoch throughput"],
                "cons": ["May miss ultra-brief events without dense sampling"],
            },
            {
                "topic": "Temporal Consistency",
                "choice": "CFR normalization + consistent spatial transforms across clip",
                "why": "Keeps optical flow / motion cues aligned across frames.",
                "where": "Preprocessing & clip augmentation.",
                "pros": ["Cleaner motion modeling"],
                "cons": ["Avoid horizontal flip for directional actions"],
            },
        ]
        models = [
            {"name": "Frozen CLIP/ConvNeXt + Temporal Head", "when_to_use": "Fastest high-leverage baseline on limited GPU.", "pros": ["Trains in seconds after caching embeddings"], "cons": ["No fine-grained pixel motion"]},
            {"name": "torchvision r3d_18 / X3D", "when_to_use": "End-to-end 3D CNN baseline on T4 GPU.", "pros": ["Simple PyTorch setup"], "cons": ["Slower than VideoMAE at scale"]},
            {"name": "VideoMAE / TimeSformer", "when_to_use": "High-accuracy action recognition with GPU & grad accum.", "pros": ["SOTA temporal modeling"], "cons": ["Heavy VRAM & compute"]},
        ]
        return decisions, models

    # array / deep_learning
    advisor = summary.get("advisor") or {}
    rec = advisor.get("recommendation", "gbdt_first")
    decisions = [
        {
            "topic": "Model Family Gate",
            "choice": "PyTorch Neural Network" if rec == "neural_network" else "Benchmark GBDT first, then TabularResNet",
            "why": " ".join(advisor.get("reasons") or ["Match model inductive bias to data size and tensor structure."]),
            "where": "Baseline modeling step on identical train/val/test splits.",
            "pros": ["Avoids wasted GPU tuning when trees win"],
            "cons": ["Extra quick baseline run"],
        },
        {
            "topic": "Numerical Stability",
            "choice": "Train-only RobustScaler + NaN/Inf audit + bf16/fp32",
            "why": "Unscaled tensors or NaN/Inf values silently destroy gradients.",
            "where": "Before TensorDataset creation.",
            "pros": ["Stable optimization", "Leak-free"],
            "cons": ["Save scaler params inside checkpoint"],
        },
    ]
    models = [
        {"name": "PyTorch TabularResNet / MLP", "when_to_use": "Multi-dimensional tensors or >50k rows.", "pros": ["Flexible architecture", "ONNX exportable"], "cons": ["Needs regularization & LR tuning"]},
        {"name": "LightGBM / XGBoost", "when_to_use": "Mandatory fast tabular benchmark.", "pros": ["Handles missing values & skewness natively"], "cons": ["Not suited to raw images/audio/tensors"]},
        {"name": "FT-Transformer", "when_to_use": "Large heterogeneous tabular datasets with categoricals.", "pros": ["Learns cross-feature attention"], "cons": ["Higher compute than GBDT"]},
    ]
    return decisions, models


def _build_complex_quizzes(modality: str, file_name: str, total_assets: int, class_count: int) -> list[dict[str, Any]]:
    if modality == "image":
        return [
            {
                "question": f'For "{file_name}" ({total_assets} images across {max(class_count, 1)} classes), why must duplicate SHA-256 / pHash images be removed BEFORE splitting train/val?',
                "options": [
                    "Duplicates crash torch.utils.data.DataLoader",
                    "Copies spanning train and val let the CNN memorize images and fake high validation accuracy",
                    "ImageNet normalization fails on identical pixel tensors",
                    "ResNet-18 automatically drops duplicate tensors inside forward()",
                ],
                "answerIndex": 1,
                "explanation": "Cross-split duplicates create silent data leakage: validation measures memorization rather than real generalization on unseen photos.",
            },
            {
                "question": "When fine-tuning a pretrained ConvNeXt or ResNet on a small dataset (< 500 images), why use two-stage training (freeze backbone → unfreeze with lower LR)?",
                "options": [
                    "Large random gradients from a fresh head can destroy pretrained edge/texture filters on epoch 1",
                    "PyTorch refuses to train frozen and unfrozen layers in the same script",
                    "Freezing the backbone disables GPU memory usage completely",
                    "Unfreezing on epoch 1 always yields higher Macro-F1",
                ],
                "answerIndex": 0,
                "explanation": "Warming up the randomly initialized head first aligns its weights; unfreezing with a 10× smaller backbone LR preserves pretrained visual representations.",
            },
            {
                "question": "Why inspect Grad-CAM heatmaps and top-k highest-loss misclassifications instead of only looking at final accuracy?",
                "options": [
                    "Grad-CAM automatically increases test accuracy by 5%",
                    "They expose shortcut learning (e.g., classifying grass/watermarks instead of the object) and mislabeled samples",
                    "Confusion matrices cannot be computed for binary image tasks",
                    "Top-loss sorting speeds up ONNX export",
                ],
                "answerIndex": 1,
                "explanation": "Vision models routinely latch onto background cues or annotation errors. Error analysis + Grad-CAM catch brittle behavior before deployment.",
            },
        ]
    if modality == "audio":
        return [
            {
                "question": "Why should speech/audio splits group by speaker_id or recording session instead of random clip shuffling?",
                "options": [
                    "Random shuffling breaks torchaudio resampling",
                    "Models can memorize speaker voice/room acoustics across splits and overestimate real-world accuracy",
                    "SpecAugment only works on speaker-grouped datasets",
                    "CrossEntropyLoss requires sorted speaker IDs",
                ],
                "answerIndex": 1,
                "explanation": "Speaker leakage makes validation measure voice/mic recognition rather than the target acoustic task.",
            },
            {
                "question": "What happens if you feed mixed 16 kHz and 44.1 kHz clips into the same MelSpectrogram without resampling?",
                "options": [
                    "Nothing — Mel filterbanks auto-detect sample rate",
                    "The same frequency bin represents different pitches across clips, corrupting spectral patterns",
                    "Clips automatically align in time",
                    "It converts mono to stereo",
                ],
                "answerIndex": 1,
                "explanation": "Consistent resampling ensures every spectrogram pixel aligns to the exact same frequency and time scale.",
            },
            {
                "question": "Which augmentation is applied directly on the Log-Mel spectrogram during training?",
                "options": ["RandomHorizontalFlip", "SpecAugment (frequency & time masking)", "OneHotEncoder", "Median imputation"],
                "answerIndex": 1,
                "explanation": "SpecAugment masks random frequency bands and time segments, making audio models robust to noise and partial occlusion.",
            },
        ]
    return [
        {
            "question": f'When training a PyTorch model on "{file_name}", why keep normalization/scaling strictly inside the training split?',
            "options": [
                "To avoid leaking validation/test mean and variance into model preprocessing",
                "PyTorch cannot normalize tensors larger than 100 rows",
                "Val loss becomes undefined otherwise",
                "AMP disables scaling on validation sets",
            ],
            "answerIndex": 0,
            "explanation": "Fitting scalers on all data leaks distribution statistics from the holdout set, inflating evaluation metrics.",
        },
        {
            "question": "Why should you always restore the best validation checkpoint (instead of saving the final epoch)?",
            "options": [
                "Final epoch weights are always smaller on disk",
                "Validation loss/F1 often peaks before training ends, after which the network overfits",
                "Early stopping corrupts state_dict keys",
                "ONNX only supports epoch 1 checkpoints",
            ],
            "answerIndex": 1,
            "explanation": "Restoring the best-validation epoch prevents shipping an overfit model from late epochs.",
        },
        {
            "question": "What is the best first debugging step if a neural network's validation loss refuses to improve?",
            "options": [
                "Triple the number of layers immediately",
                "Try overfitting a single mini-batch to near-zero loss to verify code, labels, and LR",
                "Remove the validation split entirely",
                "Switch loss from CrossEntropy to MSE",
            ],
            "answerIndex": 1,
            "explanation": "If a model cannot memorize 1 tiny batch, there is almost certainly a bug in labels, transforms, shapes, or learning rate.",
        },
    ]


def _build_complex_formulas(modality: str) -> list[dict[str, str]]:
    if modality == "image":
        return [
            {"term": "ImageNet Norm", "formula": "x' = (x − μ) / σ,  μ=(0.485,0.456,0.406)", "note": "Aligns pixel scale with pretrained timm/torchvision filters."},
            {"term": "Macro-F1", "formula": "(1/C) · Σ 2·P_c·R_c / (P_c + R_c)", "note": "Weights every class equally so minority classes can't hide."},
            {"term": "Label Smoothing", "formula": "y_smooth = (1 − ε)·y + ε/C", "note": "Prevents overconfident logits on small/noisy image sets."},
            {"term": "Imbalance Ratio", "formula": "max(n_c) / min(n_c)", "note": "≥ 2.5× warrants WeightedRandomSampler or class weights."},
            {"term": "ECE (Calibration)", "formula": "Σ (|B_m|/N) · |acc(B_m) − conf(B_m)|", "note": "Checks whether predicted 90% confidence is actually right 90% of the time."},
            {"term": "Grad-CAM", "formula": "ReLU(Σ α_k · A^k)", "note": "Highlights image regions driving the target class logit."},
        ]
    if modality == "audio":
        return [
            {"term": "Mel Scale", "formula": "m = 2595 · log₁₀(1 + f / 700)", "note": "Compresses Hz into perceptually spaced frequency bands."},
            {"term": "RMS Energy", "formula": "√(mean(x²))", "note": "Measures average clip loudness for silence/gain auditing."},
            {"term": "WER (ASR)", "formula": "(S + D + I) / N_ref", "note": "Word Error Rate from substitutions, deletions, and insertions."},
            {"term": "Clipping Check", "formula": "mean(|x| ≥ 0.99)", "note": "Flags saturated waveforms that introduce distortion."},
        ]
    return [
        {"term": "VRAM Est. (fp32)", "formula": "params × 4 B × 4 (w + g + AdamW)", "note": "Quick GPU memory baseline before choosing batch size."},
        {"term": "Effective Batch", "formula": "batch_size × grad_accum_steps", "note": "Simulates larger stable batches on limited VRAM."},
        {"term": "Cosine LR", "formula": "η_min + 0.5(η_max−η_min)(1+cos(πt/T))", "note": "Smoothly decays learning rate into flatter minima."},
        {"term": "Temperature Scale", "formula": "p = softmax(logits / T)", "note": "Single-scalar post-hoc calibration fitted on val NLL."},
    ]


async def _enrich_complex_eda_with_ai(
    eda: dict[str, Any],
    file_name: str,
    modality: str,
) -> dict[str, Any] | None:
    settings = get_settings()
    if not settings.iflow_api_key:
        return None

    rag_ctx = retrieve_ml_context(
        {
            "modality": modality,
            "domain": eda.get("domain", modality),
            "problem_type": eda.get("problem_type", modality),
            "class_distribution": eda.get("class_distribution"),
            "corrupt_count": eda.get("summary_corrupt_count", 0),
            "duplicate_count": eda.get("summary_duplicate_count", 0),
            "vfr_count": (eda.get("modality_metrics") or {}).get("vfr_count", 0),
        },
        max_tokens=900,
    )

    payload = {
        "file_name": file_name,
        "modality": modality,
        "total_assets": eda.get("rows"),
        "class_distribution": eda.get("class_distribution"),
        "modality_metrics": {
            k: v
            for k, v in (eda.get("modality_metrics") or {}).items()
            if k not in {"split_class_matrix"}  # keep compact
        },
        "findings": [i["title"] for i in (eda.get("insights") or [])[:6]],
    }

    prompt = (
        f"You are a principal Deep Learning & {modality.upper()} scientist conducting a production pre-training EDA review.\n"
        "Analyze the ACTUAL dataset metrics below (never invent numbers, never give generic tabular advice like ColumnTransformer or df.describe).\n\n"
        f"Reference Deep ML Best Practices:\n{rag_ctx}\n\n"
        f"Dataset Profile:\n{json.dumps(payload, default=str)[:3200]}\n\n"
        "Return ONLY valid JSON with these exact keys:\n"
        '{\n'
        '  "summary": "3 sharp technical sentences assessing data quality, leakage/bias risks, and the exact PyTorch training blueprint (backbone, loss, augmentation, precision).",\n'
        '  "recommendation": "1 crisp sentence naming the single highest-leverage action to improve real-world generalization.",\n'
        '  "hidden_risks": ["2-3 specific deep ML failure modes/shortcuts to check on THIS dataset (e.g., background bias, EXIF, near-duplicates, mic leakage, VFR drift)"],\n'
        '  "next_experiments": ["2-3 concrete ablation experiments to run right after the baseline"]\n'
        '}'
    )
    try:
        raw, usage = await IFlowClient.generate_with_usage_async(
            prompt,
            system_prompt=(
                f"You are a principal Deep Learning engineer specializing in {modality} datasets. "
                "Write razor-sharp, non-generic, PyTorch-first EDA insights. Return JSON only."
            ),
            temperature=0.2,
            max_tokens=550,
            json_mode=True,
            timeout=15.0,
            max_retries=1,
            model=settings.iflow_chat_model,
        )
        cleaned = raw.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict) and parsed.get("summary"):
            return {
                "summary": str(parsed["summary"]).strip(),
                "recommendation": str(parsed.get("recommendation") or "").strip(),
                "hidden_risks": [str(x).strip() for x in (parsed.get("hidden_risks") or []) if str(x).strip()][:4],
                "next_experiments": [str(x).strip() for x in (parsed.get("next_experiments") or []) if str(x).strip()][:4],
                "tokens_used": int((usage or {}).get("total_tokens") or 0),
            }
    except Exception as exc:
        logger.debug("AI complex EDA enrichment skipped: %s", exc)
    return None


async def compute_complex_eda_async(
    *,
    dataset_id: str,
    project_id: str,
    file_name: str,
    file_size: int,
    modality: str,
    summary: dict[str, Any],
    assets: list[dict[str, Any]],
    include_ai: bool = True,
) -> dict[str, Any]:
    """Build a complete, modality-native Deep ML EDA report."""
    class_dist = dict(summary.get("class_distribution") or {})
    if not class_dist and assets:
        counts = Counter(str(a.get("label") or "unlabeled") for a in assets)
        class_dist = dict(counts.most_common(50))

    total_assets = int(summary.get("asset_count") or len(assets) or summary.get("rows") or 0)
    corrupt_count = int(summary.get("corrupt_count") or 0)
    duplicate_count = int(summary.get("duplicate_count") or 0)
    completeness_pct = round(max(0.0, ((total_assets - corrupt_count) / max(1, total_assets)) * 100.0), 2)

    if modality == "image":
        modality_metrics = _compute_image_deep_metrics(summary, assets)
        domain = "computer_vision"
    elif modality == "audio":
        modality_metrics = _compute_audio_deep_metrics(summary, assets)
        domain = "audio"
    elif modality == "video":
        modality_metrics = _compute_video_deep_metrics(summary, assets)
        domain = "video"
    else:
        modality_metrics = _compute_array_deep_metrics(summary)
        domain = "deep_learning"

    class_vals = [int(v) for v in class_dist.values() if int(v) > 0]
    imbalance_ratio = round(max(class_vals) / max(min(class_vals), 1), 2) if len(class_vals) >= 2 else None
    classes_list = [
        {"label": k, "count": int(v), "pct": round((int(v) / max(1, sum(class_vals))) * 100, 1)}
        for k, v in sorted(class_dist.items(), key=lambda x: -x[1])[:24]
    ]

    insights = _build_complex_insights(modality, summary, modality_metrics, class_dist, total_assets)
    decisions, models = _build_complex_decisions_and_models(modality, summary, modality_metrics, total_assets)

    default_summary = (
        f"Audited {total_assets:,} {modality} assets in {file_name} "
        f"({completeness_pct:.1f}% readable, {len(class_dist)} class label(s)"
        + (f", imbalance {imbalance_ratio}:1" if imbalance_ratio else "")
        + "). Review split integrity, duplicate leakage, and modality distributions below before training your PyTorch pipeline."
    )

    eda: dict[str, Any] = {
        "dataset_id": dataset_id,
        "project_id": project_id,
        "file_name": file_name,
        "file_size": file_size,
        "modality": modality,
        "is_complex_modality": True,
        "rows": total_assets,
        "columns": 0,
        "truncated": False,
        "duplicate_rows": duplicate_count,
        "duplicate_pct": round((duplicate_count / max(1, total_assets)) * 100, 2),
        "memory_kb": round(file_size / 1024.0, 1),
        "total_missing_cells": corrupt_count,
        "completeness_pct": completeness_pct,
        "problem_type": str(summary.get("problem_type") or domain),
        "domain": domain,
        "complexity": "large" if total_assets >= 10_000 else ("medium" if total_assets >= 1_000 else "small"),
        "target_column": None,
        "target_reason": "Inferred from folder/manifest labels.",
        "class_distribution": class_dist,
        "target_distribution": {
            "column": "label",
            "kind": "classification" if classes_list else "unknown",
            "total": sum(class_vals),
            "unique_count": len(class_dist),
            "classes": classes_list,
            "imbalance_ratio": imbalance_ratio,
        },
        "column_profiles": [],
        "correlation": {
            "columns": [],
            "matrix": [],
            "top_target_correlations": [],
            "multicollinear_pairs": [],
        },
        "modality_metrics": modality_metrics,
        "summary_corrupt_count": corrupt_count,
        "summary_duplicate_count": duplicate_count,
        "insights": insights,
        "technical_analysis": {
            "summary": default_summary,
            "recommendation": (
                "Run a two-stage pretrained PyTorch transfer-learning baseline (frozen head → differential LR) and inspect top-loss misclassifications."
                if modality == "image"
                else "Normalize inputs consistently, split by source/group to stop leakage, and benchmark a pretrained PyTorch backbone."
            ),
            "source": "deterministic",
            "tokens_used": 0,
            "hidden_risks": [
                "Background/watermark or device shortcuts inflating validation score",
                "Near-duplicate samples (resized/recompressed) leaking across splits",
            ],
            "next_experiments": [
                "Compare frozen linear probe vs two-stage fine-tuning with differential LR",
                "Test stronger augmentation (ColorJitter/RandomErasing or SpecAugment) + label smoothing",
            ],
            "decisions": decisions,
            "models": models,
        },
        "quizzes": _build_complex_quizzes(modality, file_name, total_assets, len(class_dist)),
        "formulas": _build_complex_formulas(modality),
        "sample_rows": [],
    }

    if include_ai:
        ai_brief = await _enrich_complex_eda_with_ai(eda, file_name, modality)
        if ai_brief:
            eda["technical_analysis"]["summary"] = ai_brief["summary"]
            if ai_brief.get("recommendation"):
                eda["technical_analysis"]["recommendation"] = ai_brief["recommendation"]
            if ai_brief.get("hidden_risks"):
                eda["technical_analysis"]["hidden_risks"] = ai_brief["hidden_risks"]
            if ai_brief.get("next_experiments"):
                eda["technical_analysis"]["next_experiments"] = ai_brief["next_experiments"]
            eda["technical_analysis"]["source"] = "ai"
            eda["technical_analysis"]["tokens_used"] = ai_brief["tokens_used"]

    return eda
