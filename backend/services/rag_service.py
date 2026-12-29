"""Multi-query, dataset-aware RAG orchestration for Omnix notebooks and chat."""

from __future__ import annotations

from rag.pgvector_store import reciprocal_rank_fusion
from rag.vector_store import search_chunks_with_budget, search_documents_with_metadata

# Raised substantially so deep ML notebooks receive complete PyTorch recipes,
# leakage checks, augmentation pipelines, training loops, and evaluation code.
NOTEBOOK_RAG_MAX_TOKENS = 2200
CHAT_RAG_MAX_TOKENS = 900

RAG_QUERIES: dict[tuple[str, str], str] = {
    ("classification", "tabular"): "classification pipeline tabular data preprocessing feature engineering stratified split evaluation",
    ("regression", "tabular"): "regression pipeline tabular data continuous target feature engineering residuals rmse mae",
    ("clustering", "tabular"): "clustering unsupervised segmentation kmeans dbscan silhouette pca",
    ("anomaly_detection", "tabular"): "anomaly detection outlier isolation forest precision recall tabular",
    ("classification", "nlp"): "NLP text classification sentiment analysis transformer BERT preprocessing model training",
    ("regression", "nlp"): "NLP text regression sentiment score prediction transformer embeddings",
    ("classification", "time_series"): "time series classification sequence data LSTM 1D CNN temporal split",
    ("regression", "time_series"): "time series forecasting regression lag features temporal validation rmse mae",
    ("text_generation", "nlp"): "text generation language model GPT transformer seq2seq tokenization",
    ("time_series_forecasting", "time_series"): "time series forecasting temporal split LSTM XGBoost lag features",
    ("classification", "deep_learning"): "deep learning pytorch neural network TabularResNet AdamW CosineAnnealingLR AMP early stopping",
    ("regression", "deep_learning"): "deep learning regression pytorch MLP SmoothL1Loss AMP early stopping ONNX",
    ("deep_learning", "deep_learning"): "deep learning pytorch neural network architecture training loop AMP early stopping calibration ONNX",
    ("array", "array"): "deep learning pytorch tensor array npy npz Dataset DataLoader TabularResNet AMP VRAM early stopping",
    ("classification", "computer_vision"): "computer vision pytorch ImageFolder timm ConvNeXt ResNet transfer learning augmentation Grad-CAM AMP",
    ("regression", "computer_vision"): "computer vision pytorch regression image prediction ConvNeXt augmentation AMP",
    ("computer_vision", "computer_vision"): "computer vision pytorch zip ImageFolder timm ConvNeXt two-stage fine-tuning augmentation Grad-CAM ONNX",
    ("image", "image"): "computer vision pytorch zip ImageFolder timm ConvNeXt two-stage fine-tuning augmentation Grad-CAM ONNX",
    ("audio", "audio"): "audio speech pytorch torchaudio Log-Mel spectrogram SpecAugment Wav2Vec2 AST Whisper resampling",
    ("video", "video"): "video temporal pytorch VideoMAE TimeSformer sparse frame sampling decord PyAV VFR gradient accumulation",
}


def _detect_effective_modality(dataset_info: dict) -> str | None:
    modality = str(dataset_info.get("modality") or "").lower().strip()
    if modality in {"image", "audio", "video", "array", "computer_vision", "deep_learning"}:
        return modality
    domain = str(dataset_info.get("domain") or "").lower().strip()
    if domain in {"computer_vision", "audio", "video", "deep_learning"}:
        return domain
    problem = str(dataset_info.get("problem_type") or "").lower().strip()
    if problem in {"computer_vision", "audio", "video", "deep_learning"}:
        return problem
    return None


def _build_aspect_queries(dataset_info: dict) -> list[str]:
    """Synthesize focused multi-aspect queries from actual dataset quality signals."""
    problem = str(dataset_info.get("problem_type") or "classification")
    domain = str(dataset_info.get("domain") or "tabular")
    modality = _detect_effective_modality(dataset_info)

    base_query = RAG_QUERIES.get(
        (problem, domain),
        RAG_QUERIES.get(
            (modality or "", modality or ""),
            f"{problem} {domain} machine learning pipeline preprocessing model training evaluation",
        ),
    )
    queries = [base_query]

    # Aspect 2: data quality, leakage & splitting signals detected by profilers.
    quality_terms: list[str] = []
    if (dataset_info.get("corrupt_count") or 0) > 0:
        quality_terms.append("corrupt unreadable image verification skip broken")
    if (dataset_info.get("duplicate_count") or 0) > 0:
        quality_terms.append("duplicate leakage cross split phash sha256 deduplication")
    class_dist = dataset_info.get("class_distribution")
    if isinstance(class_dist, dict) and len(class_dist) >= 2:
        vals = [int(v) for v in class_dist.values() if isinstance(v, (int, float)) and v > 0]
        if vals and max(vals) / max(min(vals), 1) >= 2.5:
            quality_terms.append("class imbalance WeightedRandomSampler class weights macro F1 PR-AUC")
        elif vals and min(vals) < 150:
            quality_terms.append("small dataset two-stage transfer learning freeze backbone augmentation label smoothing")
    if dataset_info.get("is_archive") or str(dataset_info.get("source_name") or "").lower().endswith(".zip"):
        quality_terms.append("safe zip extraction ImageFolder train val split detection")
    if (dataset_info.get("vfr_count") or 0) > 0:
        quality_terms.append("variable frame rate VFR CFR ffprobe normalization")
    if (dataset_info.get("clipping_count") or 0) > 0 or (dataset_info.get("silent_count") or 0) > 0:
        quality_terms.append("audio clipping RMS silence trimming resampling 16kHz")
    if modality in {"image", "computer_vision"}:
        quality_terms.append("computer vision EDA resolution aspect ratio channel stats shortcut detection")
    elif modality == "audio":
        quality_terms.append("audio EDA sample rate duration speaker split leakage")
    elif modality == "video":
        quality_terms.append("video EDA fps codec duration source grouped split")
    elif modality == "array":
        quality_terms.append("tensor array NaN Inf normalization VRAM advisor")

    if quality_terms:
        queries.append(" ".join(quality_terms))

    # Aspect 3: evaluation, explainability, calibration & export.
    if modality in {"image", "computer_vision"}:
        queries.append("evaluation confusion matrix Macro-F1 Grad-CAM top loss misclassified error analysis ONNX export")
    elif modality == "audio":
        queries.append("audio evaluation WER CER Macro-F1 spectrogram failure analysis ONNX export")
    elif modality == "video":
        queries.append("video evaluation mAP Macro-F1 temporal smoothing keyframe error analysis ONNX export")
    elif modality in {"array", "deep_learning"}:
        queries.append("deep learning evaluation calibration temperature scaling ECE early stopping checkpoint resume ONNX export")

    return queries


def _infer_query_modality(query: str) -> str | None:
    q = query.lower()
    if any(k in q for k in ("image", "vision", "cv", "cnn", "resnet", "convnext", "vit", "grad-cam", "gradcam", "yolo", "bbox", "segmentation", "unet")):
        return "image"
    if any(k in q for k in ("audio", "speech", "wav", "mp3", "flac", "mel", "spectrogram", "whisper", "wav2vec", "wer", "cer", "specaugment")):
        return "audio"
    if any(k in q for k in ("video", "mp4", "fps", "vfr", "cfr", "videomae", "timesformer", "decord", "pyav", "frame sampling")):
        return "video"
    if any(k in q for k in ("pytorch", "neural network", "deep learning", "tensor", "npz", "npy", "adamw", "mixed precision", "amp", "onnx")):
        return "deep_learning"
    return None


def retrieve_ml_context(dataset_info: dict, max_tokens: int = NOTEBOOK_RAG_MAX_TOKENS) -> str:
    context, _ = retrieve_ml_context_with_citations(dataset_info, max_tokens=max_tokens)
    return context


def retrieve_ml_context_with_citations(
    dataset_info: dict,
    k: int = 7,
    max_tokens: int = NOTEBOOK_RAG_MAX_TOKENS,
) -> tuple[str, list[dict]]:
    modality = _detect_effective_modality(dataset_info)
    aspect_queries = _build_aspect_queries(dataset_info)

    per_query_results: list[list[dict]] = []
    for q in aspect_queries:
        hits = search_chunks_with_budget(
            q,
            k=max(4, k),
            max_tokens=max_tokens,
            max_per_doc=3 if modality else 2,
            modality=modality,
        )
        if hits:
            per_query_results.append(hits)

    # True multi-list Reciprocal Rank Fusion so all aspect queries carry equal weight
    # (instead of chained pairwise fusion that over-weights the last query).
    merged: list[dict] = []
    if len(per_query_results) == 1:
        merged = per_query_results[0]
    elif len(per_query_results) > 1:
        rrf_k = 60.0
        scores_by_key: dict[tuple[str, str, str], float] = {}
        item_by_key: dict[tuple[str, str, str], dict] = {}
        for result_list in per_query_results:
            for rank, item in enumerate(result_list, start=1):
                key = (
                    str(item.get("doc_id") or ""),
                    str(item.get("section") or ""),
                    str(item.get("content") or "")[:120],
                )
                scores_by_key[key] = scores_by_key.get(key, 0.0) + 1.0 / (rrf_k + rank)
                if key not in item_by_key:
                    item_by_key[key] = item
        ranked_keys = sorted(scores_by_key.keys(), key=lambda x: scores_by_key[x], reverse=True)
        merged = [
            {**item_by_key[key], "rrf_score": round(scores_by_key[key], 6)}
            for key in ranked_keys[: max(k * 2, 10)]
        ]

    if not merged:
        hits = search_documents_with_metadata(aspect_queries[0], k=min(k, 2))
        context = "\n\n".join(hit["content"][: max_tokens * 2] for hit in hits)
        citations = [
            {"doc_id": hit["doc_id"], "title": hit["title"], "score": hit["score"]}
            for hit in hits
        ]
        return context, citations

    # Pack merged chunks strictly inside max_tokens with doc diversity cap.
    selected: list[dict] = []
    doc_counts: dict[str, int] = {}
    tokens_used = 0
    max_per_doc = 3 if modality else 2
    for chunk in merged:
        doc_id = str(chunk.get("doc_id") or "")
        if doc_counts.get(doc_id, 0) >= max_per_doc:
            continue
        cost = int(chunk.get("tokens_est") or max(1, len(str(chunk.get("content") or "")) // 4))
        if selected and tokens_used + cost > max_tokens:
            continue
        selected.append(chunk)
        doc_counts[doc_id] = doc_counts.get(doc_id, 0) + 1
        tokens_used += cost
        if len(selected) >= k or tokens_used >= max_tokens:
            break

    context = "\n\n".join(
        f"[{chunk['title']} — {chunk['section']}]\n{chunk['content']}"
        for chunk in selected
    )
    seen_docs: dict[str, dict] = {}
    for chunk in selected:
        doc_id = chunk["doc_id"]
        score = float(chunk.get("rrf_score") if chunk.get("rrf_score") is not None else (chunk.get("score") or 0.0))
        if doc_id not in seen_docs or score > seen_docs[doc_id]["score"]:
            seen_docs[doc_id] = {
                "doc_id": doc_id,
                "title": chunk["title"],
                "score": round(score, 4),
            }
    return context, list(seen_docs.values())


def search_guide_citations(
    query: str,
    k: int = 4,
    max_tokens: int = CHAT_RAG_MAX_TOKENS,
    modality: str | None = None,
) -> list[dict]:
    """Return citation metadata plus rich grounded snippets for chat prompts."""
    inferred_modality = modality or _infer_query_modality(query)
    chunks = search_chunks_with_budget(
        query,
        k=k,
        max_tokens=max_tokens,
        max_per_doc=2 if inferred_modality else 1,
        modality=inferred_modality,
    )
    if not chunks:
        return []
    return [
        {
            "doc_id": chunk["doc_id"],
            "title": chunk["title"],
            "section": chunk["section"],
            "score": chunk["score"],
            "snippet": chunk["content"],
        }
        for chunk in chunks
    ]
