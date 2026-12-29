from collections import Counter
import logging
import math
import re
import threading

from config import BASE_DIR

logger = logging.getLogger(__name__)
_index_lock = threading.Lock()

_TOKEN_RE = re.compile(r"[a-z0-9_]+")
_TAGS_LINE_RE = re.compile(r"^\s*tags\s*:\s*(.+)$", re.IGNORECASE | re.MULTILINE)
_HEADING_SPLIT_RE = re.compile(r"(?m)^(?=##\s+)")
_APPROX_CHARS_PER_TOKEN = 4
_DEFAULT_MAX_CHUNK_CHARS = 1800  # ~450 tokens so full PyTorch recipes stay intact
_knowledge_dir = BASE_DIR / "knowledge"

# Short domain acronyms & terms that should never be aggressively stemmed.
_PROTECTED_TERMS = frozenset(
    {
        "amp", "api", "asr", "ast", "auc", "bce", "bert", "catboost", "cer", "cfr", "clip",
        "cnn", "coco", "cpu", "csv", "cuda", "dbscan", "dice", "eda", "ema", "exif", "fft",
        "f1", "fp16", "bf16", "fp32", "fps", "gan", "gbdt", "gelu", "gpu", "gpt", "gru",
        "hubert", "iou", "iqr", "jsonl", "knn", "lightgbm", "llm", "lora", "lstm", "mae",
        "map", "mape", "mel", "mfcc", "mlp", "mps", "mse", "ner", "nlp", "nms", "nn", "ocr",
        "onnx", "optuna", "pca", "peft", "phash", "png", "pr", "pytorch", "r2", "rag",
        "resnet", "rms", "rmse", "rnn", "roc", "rtdetr", "segformer", "shap", "silu",
        "smape", "snr", "specaugment", "ssl", "svm", "timm", "tta", "unet", "vad", "vfr",
        "vit", "vram", "wav", "wav2vec", "wav2vec2", "wer", "whisper", "xgboost", "yolo",
        "zip", "npz", "npy", "parquet",
    }
)

# Lightweight concept expansion map to improve recall on pure-Python retrieval.
_SYNONYMS: dict[str, tuple[str, ...]] = {
    "cv": ("computer_vision", "image", "vision", "timm", "torchvision"),
    "image": ("computer_vision", "vision", "img", "imagefolder", "albumentations"),
    "images": ("computer_vision", "vision", "imagefolder", "albumentations"),
    "vision": ("computer_vision", "image", "convnext", "resnet", "vit"),
    "zip": ("archive", "zipfile", "extract", "safe", "imagefolder"),
    "imbalance": ("class_weight", "weightedrandomsampler", "macro_f1", "pr_auc", "stratified"),
    "imbalanced": ("class_weight", "weightedrandomsampler", "macro_f1", "pr_auc", "stratified"),
    "leakage": ("duplicate", "groupkfold", "split", "phash", "cross_split", "memorize"),
    "duplicate": ("leakage", "phash", "sha256", "dedup", "cross_split"),
    "duplicates": ("leakage", "phash", "sha256", "dedup", "cross_split"),
    "corrupt": ("unreadable", "pil", "verify", "quality", "broken"),
    "overfit": ("dropout", "weight_decay", "early_stopping", "augmentation", "label_smoothing"),
    "overfitting": ("dropout", "weight_decay", "early_stopping", "augmentation", "label_smoothing"),
    "augment": ("augmentation", "albumentations", "transforms", "mixup", "cutmix", "specaugment"),
    "augmentation": ("transforms", "albumentations", "mixup", "cutmix", "specaugment"),
    "transfer": ("pretrained", "finetune", "freeze", "backbone", "timm"),
    "finetune": ("transfer", "pretrained", "differential_lr", "freeze", "warmup"),
    "dl": ("deep_learning", "pytorch", "neural_network", "amp"),
    "deep_learning": ("pytorch", "neural_network", "adamw", "cosine", "amp"),
    "nn": ("deep_learning", "neural_network", "pytorch", "mlp", "resnet"),
    "audio": ("torchaudio", "spectrogram", "mel", "specaugment", "whisper", "wav2vec2", "ast"),
    "speech": ("audio", "asr", "whisper", "wav2vec2", "wer", "cer", "speaker"),
    "clipping": ("audio", "peak", "rms", "distortion", "normalize"),
    "video": ("temporal", "videomae", "timesformer", "decord", "pyav", "ffprobe", "vfr"),
    "vfr": ("video", "cfr", "fps", "ffprobe", "frame_rate"),
    "object_detection": ("yolo", "bbox", "map", "rtdetr", "nms"),
    "anomaly": ("isolation_forest", "outlier", "anomaly_detection", "precision_recall"),
    "segmentation": ("unet", "segformer", "mask", "iou", "dice", "albumentations"),
    "array": ("tensor", "npy", "npz", "parquet", "vram", "nan", "inf"),
    "tensor": ("array", "npy", "npz", "pytorch", "vram", "dtype"),
    "explain": ("gradcam", "shap", "error_analysis", "saliency", "confusion_matrix"),
    "explainability": ("gradcam", "shap", "error_analysis", "confusion_matrix"),
    "gradcam": ("explainability", "saliency", "cam", "attention", "shortcut"),
    "deploy": ("onnx", "export", "inference", "torchscript", "quantization"),
    "calibration": ("temperature_scaling", "ece", "brier", "probabilities"),
    "amp": ("mixed_precision", "gradscaler", "autocast", "fp16", "bf16"),
    "oom": ("gradient_accumulation", "batch_size", "vram", "amp", "checkpointing"),
}

_MODALITY_DOC_AFFINITY: dict[str, set[str]] = {
    "image": {
        "computer_vision_pipeline.txt",
        "object_detection_and_segmentation.txt",
        "deep_ml_eda_and_diagnostics.txt",
        "deep_learning_pipeline.txt",
        "model_evaluation.txt",
        "testing_and_validation.txt",
    },
    "computer_vision": {
        "computer_vision_pipeline.txt",
        "object_detection_and_segmentation.txt",
        "deep_ml_eda_and_diagnostics.txt",
        "deep_learning_pipeline.txt",
        "model_evaluation.txt",
        "testing_and_validation.txt",
    },
    "audio": {
        "audio_pipeline.txt",
        "deep_ml_eda_and_diagnostics.txt",
        "deep_learning_pipeline.txt",
        "model_evaluation.txt",
        "testing_and_validation.txt",
    },
    "video": {
        "video_pipeline.txt",
        "computer_vision_pipeline.txt",
        "object_detection_and_segmentation.txt",
        "deep_ml_eda_and_diagnostics.txt",
        "deep_learning_pipeline.txt",
        "model_evaluation.txt",
    },
    "array": {
        "deep_learning_pipeline.txt",
        "deep_ml_eda_and_diagnostics.txt",
        "model_evaluation.txt",
        "testing_and_validation.txt",
        "hyperparameter_tuning.txt",
    },
    "deep_learning": {
        "deep_learning_pipeline.txt",
        "deep_ml_eda_and_diagnostics.txt",
        "hyperparameter_tuning.txt",
        "model_evaluation.txt",
        "testing_and_validation.txt",
    },
}

_documents: dict[str, str] = {}
_doc_tokens: dict[str, Counter[str]] = {}
_doc_tags: dict[str, set[str]] = {}
_doc_lengths: dict[str, int] = {}
_doc_freq: Counter[str] = Counter()
_total_doc_length: int = 0

# Section-level chunk index for token-budgeted RAG retrieval.
_doc_chunks: dict[str, list[dict]] = {}
_chunk_freq: Counter[str] = Counter()
_total_chunks: int = 0
_total_chunk_length: int = 0


def _light_stem(token: str) -> str:
    if len(token) <= 3 or token in _PROTECTED_TERMS or token.isdigit():
        return token
    if token.endswith("ies") and len(token) > 5:
        return token[:-3] + "y"
    if token.endswith("ing") and len(token) > 6:
        base = token[:-3]
        if len(base) >= 3 and base[-1] == base[-2]:
            return base[:-1]
        return base
    if token.endswith("ed") and len(token) > 5:
        base = token[:-2]
        if len(base) >= 3 and base[-1] == base[-2]:
            return base[:-1]
        return base
    if token.endswith("es") and len(token) > 5 and token[-3] in "sxzho":
        return token[:-2]
    if token.endswith("s") and not token.endswith("ss") and len(token) > 4:
        return token[:-1]
    return token


def _tokenize(text: str, *, stem: bool = True) -> list[str]:
    raw = _TOKEN_RE.findall(text.lower())
    if not stem:
        return raw
    return [_light_stem(tok) for tok in raw]


def _bigrams(tokens: list[str]) -> set[str]:
    if len(tokens) < 2:
        return set()
    return {f"{tokens[i]}_{tokens[i + 1]}" for i in range(len(tokens) - 1)}


def _expand_query_tokens(query: str) -> tuple[dict[str, float], set[str]]:
    """Return weighted stemmed query terms (exact=1.0, synonym=0.45) and exact bigrams."""
    raw_tokens = _tokenize(query, stem=False)
    stemmed = [_light_stem(tok) for tok in raw_tokens]
    weights: dict[str, float] = {}
    for tok, st in zip(raw_tokens, stemmed):
        weights[st] = max(weights.get(st, 0.0), 1.0)
        for key in (tok, st):
            for syn in _SYNONYMS.get(key, ()):
                for syn_part in _tokenize(syn, stem=True):
                    if syn_part not in weights:
                        weights[syn_part] = 0.45
    return weights, _bigrams(stemmed)


def _estimate_tokens(text: str) -> int:
    return max(1, (len(text) + _APPROX_CHARS_PER_TOKEN - 1) // _APPROX_CHARS_PER_TOKEN)


def _doc_title_from_id(doc_id: str) -> str:
    stem = doc_id.rsplit(".", 1)[0]
    return stem.replace("_", " ").replace("-", " ").title()


def _extract_tags(doc_text: str) -> set[str]:
    match = _TAGS_LINE_RE.search(doc_text[:800])
    if not match:
        return set()
    return set(_tokenize(match.group(1), stem=True))


def _compact_chunk_text(text: str) -> str:
    """Strip redundant horizontal banner lines and collapse excessive blank lines."""
    lines: list[str] = []
    prev_blank = False
    for line in text.splitlines():
        stripped = line.strip()
        if stripped.startswith("#") and len(stripped) >= 12 and set(stripped[1:].strip()) <= {"=", "-", "*"}:
            continue
        if not stripped:
            if not prev_blank:
                lines.append("")
            prev_blank = True
            continue
        prev_blank = False
        lines.append(line.rstrip())
    return "\n".join(lines).strip()


def _split_blocks_code_aware(section_text: str) -> list[str]:
    """Split a section into paragraphs while keeping fenced code blocks intact."""
    blocks: list[str] = []
    buf: list[str] = []
    in_fence = False
    for line in section_text.splitlines():
        stripped = line.strip()
        if stripped.startswith("```"):
            in_fence = not in_fence
            buf.append(line)
            continue
        if not in_fence and not stripped:
            if buf:
                blocks.append("\n".join(buf).strip())
                buf = []
        else:
            buf.append(line)
    if buf:
        blocks.append("\n".join(buf).strip())
    return [b for b in blocks if b]


def _split_oversized_section(section_text: str, section_title: str, max_chars: int) -> list[tuple[str, str]]:
    """Split a large section along paragraph boundaries without cutting fenced code blocks."""
    paragraphs = _split_blocks_code_aware(section_text)
    if not paragraphs:
        return []

    parts: list[tuple[str, str]] = []
    buf: list[str] = []
    buf_len = 0
    for para in paragraphs:
        para_len = len(para)
        if buf and buf_len + para_len + 2 > max_chars:
            parts.append((section_title, "\n\n".join(buf)))
            buf = [para]
            buf_len = para_len
        else:
            buf.append(para)
            buf_len += para_len + (2 if len(buf) > 1 else 0)
    if buf:
        parts.append((section_title, "\n\n".join(buf)))
    return parts


def _chunk_document(doc_text: str, max_chunk_chars: int = _DEFAULT_MAX_CHUNK_CHARS) -> list[tuple[str, str]]:
    """Split a markdown/text knowledge guide into compact heading-aligned, code-safe chunks."""
    cleaned = _compact_chunk_text(doc_text)
    if not cleaned:
        return []

    raw_sections = [s.strip() for s in _HEADING_SPLIT_RE.split(cleaned) if s.strip()]
    chunks: list[tuple[str, str]] = []
    for raw in raw_sections:
        first_line = raw.splitlines()[0].strip()
        if first_line.startswith("## "):
            section_title = first_line[3:].strip()
        elif first_line.startswith("# "):
            section_title = first_line[2:].strip()
        else:
            section_title = "Overview"

        if len(raw) <= max_chunk_chars:
            chunks.append((section_title, raw))
        else:
            chunks.extend(_split_oversized_section(raw, section_title, max_chunk_chars))

    return chunks


def is_vector_store_available() -> bool:
    """Lightweight BM25+ hybrid knowledge index has zero heavy ML/DB dependencies."""
    return True


def reset_vector_store() -> None:
    global _total_doc_length, _total_chunks, _total_chunk_length
    _documents.clear()
    _doc_tokens.clear()
    _doc_tags.clear()
    _doc_lengths.clear()
    _doc_freq.clear()
    _total_doc_length = 0
    _doc_chunks.clear()
    _chunk_freq.clear()
    _total_chunks = 0
    _total_chunk_length = 0


def _load_text_fallback() -> list[str]:
    if _documents:
        return list(_documents.values())
    with _index_lock:
        if not _documents and _knowledge_dir.exists():
            for path in sorted(_knowledge_dir.glob("*.txt")):
                try:
                    add_document(path.read_text(encoding="utf-8"), path.name)
                except OSError:
                    continue
        return list(_documents.values())


def add_document(doc_text: str, doc_id: str, retry: bool = True) -> None:
    """Index a document and its code-safe section chunks (idempotent by doc_id)."""
    global _total_doc_length, _total_chunks, _total_chunk_length

    if doc_id in _doc_tokens:
        _total_doc_length = max(0, _total_doc_length - _doc_lengths.get(doc_id, 0))
        for token in _doc_tokens[doc_id]:
            _doc_freq[token] = max(0, _doc_freq[token] - 1)
            if _doc_freq[token] == 0:
                del _doc_freq[token]

    if doc_id in _doc_chunks:
        for chunk in _doc_chunks[doc_id]:
            _total_chunks = max(0, _total_chunks - 1)
            _total_chunk_length = max(0, _total_chunk_length - chunk["length"])
            for token in chunk["tf_map"]:
                _chunk_freq[token] = max(0, _chunk_freq[token] - 1)
                if _chunk_freq[token] == 0:
                    del _chunk_freq[token]

    tokens = _tokenize(doc_text)
    counts = Counter(tokens)
    tags = _extract_tags(doc_text)

    _documents[doc_id] = doc_text
    _doc_tokens[doc_id] = counts
    _doc_tags[doc_id] = tags
    _doc_lengths[doc_id] = len(tokens)
    _total_doc_length += len(tokens)
    for token in counts:
        _doc_freq[token] += 1

    title = _doc_title_from_id(doc_id)
    title_tokens = set(_tokenize(title))
    chunk_entries: list[dict] = []
    for section_title, chunk_text in _chunk_document(doc_text):
        sec_tokens = _tokenize(section_title)
        body_tokens = _tokenize(chunk_text)
        c_tokens = sec_tokens + body_tokens
        if not c_tokens:
            continue
        tf_map = Counter(c_tokens)
        entry = {
            "doc_id": doc_id,
            "title": title,
            "section": section_title,
            "section_tokens": set(sec_tokens),
            "title_tokens": title_tokens,
            "bigrams": _bigrams(c_tokens),
            "content": chunk_text,
            "tokens_est": _estimate_tokens(chunk_text),
            "tf_map": tf_map,
            "length": len(c_tokens),
            "tags": tags,
        }
        chunk_entries.append(entry)
        _total_chunks += 1
        _total_chunk_length += len(c_tokens)
        for token in tf_map:
            _chunk_freq[token] += 1
    _doc_chunks[doc_id] = chunk_entries


def search_chunks_with_budget(
    query: str,
    k: int = 5,
    max_tokens: int = 1200,
    max_per_doc: int = 2,
    min_score: float = 0.0,
    modality: str | None = None,
    preferred_docs: set[str] | None = None,
) -> list[dict]:
    """Return top-scoring section chunks packed inside a strict token budget.

    Combines stemmed BM25 + synonym expansion + section/title/tag weighting +
    phrase bigram boosts + modality affinity so deep ML queries return crisp,
    actionable PyTorch recipes instead of unrelated tabular boilerplate.
    """
    if not _documents:
        _load_text_fallback()

    if not _doc_chunks or k <= 0 or max_tokens <= 0:
        return []

    term_weights, query_bigrams = _expand_query_tokens(query)
    if not term_weights:
        return []

    num_chunks = max(1, _total_chunks)
    avg_cl = _total_chunk_length / num_chunks if _total_chunk_length > 0 else 1.0
    k1 = 1.5
    b = 0.75

    term_idf: dict[str, float] = {}
    for term in term_weights:
        df = _chunk_freq.get(term, 0)
        if df > 0:
            term_idf[term] = math.log(1.0 + (num_chunks - df + 0.5) / (df + 0.5))
        else:
            term_idf[term] = 0.0

    affinity_docs = set(preferred_docs or ())
    if modality:
        affinity_docs |= _MODALITY_DOC_AFFINITY.get(modality.lower(), set())

    scored: list[tuple[float, dict]] = []
    for chunk_list in _doc_chunks.values():
        for chunk in chunk_list:
            tf_map = chunk["tf_map"]
            tags = chunk["tags"]
            sec_tokens = chunk["section_tokens"]
            title_tokens = chunk["title_tokens"]
            cl = chunk["length"] or 1
            score = 0.0
            exact_hits = 0

            for term, q_weight in term_weights.items():
                tf = tf_map.get(term, 0)
                in_tags = term in tags
                in_sec = term in sec_tokens
                in_title = term in title_tokens
                if tf == 0 and not in_tags and not in_sec and not in_title:
                    continue
                if q_weight >= 1.0 and (tf > 0 or in_tags or in_sec):
                    exact_hits += 1
                idf = term_idf[term] or math.log(1.0 + num_chunks)
                if tf > 0:
                    denom = tf + k1 * (1.0 - b + b * (cl / avg_cl))
                    score += q_weight * idf * ((tf * (k1 + 1.0)) / denom)
                if in_sec:
                    score += q_weight * idf * 1.4
                if in_title:
                    score += q_weight * idf * 0.9
                if in_tags:
                    score += q_weight * idf * 1.3

            if score <= min_score:
                continue

            # Phrase / bigram boost for exact multi-word technical concepts.
            if query_bigrams:
                bg_overlap = len(query_bigrams & chunk["bigrams"])
                if bg_overlap:
                    score += bg_overlap * 1.75

            # Bonus when multiple distinct exact query terms match.
            if exact_hits >= 3:
                score *= 1.15

            # Modality affinity so CV/audio/video queries prefer PyTorch domain guides.
            if affinity_docs and chunk["doc_id"] in affinity_docs:
                score *= 1.35

            scored.append((score, chunk))

    scored.sort(key=lambda item: item[0], reverse=True)

    selected: list[dict] = []
    doc_counts: dict[str, int] = {}
    seen_sections: set[tuple[str, str]] = set()
    tokens_used = 0

    for score, chunk in scored:
        doc_id = chunk["doc_id"]
        sec_key = (doc_id, chunk["section"])
        if doc_counts.get(doc_id, 0) >= max_per_doc:
            continue
        if sec_key in seen_sections:
            continue
        cost = chunk["tokens_est"]
        if selected and tokens_used + cost > max_tokens:
            continue
        content = chunk["content"]
        if not selected and cost > max_tokens:
            max_chars = max(160, max_tokens * _APPROX_CHARS_PER_TOKEN)
            content = content[:max_chars].rstrip()
            cost = _estimate_tokens(content)

        selected.append(
            {
                "doc_id": doc_id,
                "title": chunk["title"],
                "section": chunk["section"],
                "score": round(score, 4),
                "content": content,
                "tokens_est": cost,
            }
        )
        doc_counts[doc_id] = doc_counts.get(doc_id, 0) + 1
        seen_sections.add(sec_key)
        tokens_used += cost
        if len(selected) >= k or tokens_used >= max_tokens:
            break

    return selected


def search_documents_with_metadata(query: str, k: int = 4, retry: bool = True) -> list[dict]:
    """Return top-k knowledge documents with doc_id, title, score, and content ranked by BM25+."""
    if not _documents:
        _load_text_fallback()

    if not _documents or k <= 0:
        return []

    term_weights, _ = _expand_query_tokens(query)
    if not term_weights:
        return [
            {
                "doc_id": doc_id,
                "title": _doc_title_from_id(doc_id),
                "score": 0.0,
                "content": content,
            }
            for doc_id, content in list(_documents.items())[:k]
        ]

    num_docs = len(_documents)
    avg_dl = _total_doc_length / max(1, num_docs)
    k1 = 1.5
    b = 0.75

    scores: list[tuple[float, str]] = []
    for doc_id, tf_map in _doc_tokens.items():
        dl = _doc_lengths[doc_id] or 1
        tags = _doc_tags.get(doc_id, set())
        title_tokens = set(_tokenize(_doc_title_from_id(doc_id)))
        score = 0.0
        for term, q_weight in term_weights.items():
            tf = tf_map.get(term, 0)
            in_tags = term in tags
            in_title = term in title_tokens
            if tf == 0 and not in_tags and not in_title:
                continue
            df = _doc_freq.get(term, 0)
            idf = math.log(1.0 + (num_docs - df + 0.5) / (df + 0.5))
            if tf > 0:
                denom = tf + k1 * (1.0 - b + b * (dl / avg_dl))
                score += q_weight * idf * ((tf * (k1 + 1.0)) / denom)
            if in_tags:
                score += q_weight * idf * 1.6
            if in_title:
                score += q_weight * idf * 1.2
        scores.append((score, doc_id))

    scores.sort(key=lambda item: item[0], reverse=True)
    return [
        {
            "doc_id": doc_id,
            "title": _doc_title_from_id(doc_id),
            "score": round(score, 4),
            "content": _documents[doc_id],
        }
        for score, doc_id in scores[:k]
    ]


def search_documents(query: str, k: int = 4, retry: bool = True) -> list[str]:
    """Return top-k knowledge documents ranked by BM25+ without PyTorch or ChromaDB."""
    return [item["content"] for item in search_documents_with_metadata(query, k=k, retry=retry)]
