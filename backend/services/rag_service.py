from rag.vector_store import search_chunks_with_budget, search_documents_with_metadata

NOTEBOOK_RAG_MAX_TOKENS = 1200
CHAT_RAG_MAX_TOKENS = 350

RAG_QUERIES = {
    ("classification", "tabular"): "classification pipeline tabular data machine learning preprocessing model training evaluation",
    ("regression", "tabular"): "regression pipeline tabular data continuous target feature engineering model training evaluation",
    ("clustering", "tabular"): "clustering unsupervised segmentation kmeans dbscan silhouette pca",
    ("anomaly_detection", "tabular"): "anomaly detection outlier isolation forest precision recall tabular",
    ("classification", "nlp"): "NLP text classification sentiment analysis transformer BERT preprocessing model training",
    ("regression", "nlp"): "NLP text regression sentiment score prediction transformer embeddings",
    ("classification", "time_series"): "time series classification sequence data LSTM RNN model training forecasting",
    ("regression", "time_series"): "time series forecasting regression ARIMA Prophet LSTM model training prediction",
    ("text_generation", "nlp"): "text generation language model GPT transformer seq2seq text preprocessing tokens",
    ("time_series_forecasting", "time_series"): "time series forecasting ARIMA Prophet LSTM sequence prediction model training",
    ("classification", "deep_learning"): "deep learning neural network CNN image classification transfer learning ResNet training",
    ("regression", "deep_learning"): "deep learning regression neural network MLP training optimization",
    ("classification", "computer_vision"): "computer vision CNN image classification transfer learning ResNet VGG training",
    ("regression", "computer_vision"): "computer vision regression image prediction CNN model training",
}


def retrieve_ml_context(dataset_info: dict, max_tokens: int = NOTEBOOK_RAG_MAX_TOKENS) -> str:
    context, _ = retrieve_ml_context_with_citations(dataset_info, max_tokens=max_tokens)
    return context


def retrieve_ml_context_with_citations(
    dataset_info: dict,
    k: int = 5,
    max_tokens: int = NOTEBOOK_RAG_MAX_TOKENS,
) -> tuple[str, list[dict]]:
    problem = dataset_info.get("problem_type", "classification")
    domain = dataset_info.get("domain", "tabular")

    query_key = (problem, domain)
    query = RAG_QUERIES.get(
        query_key,
        f"{problem} {domain} machine learning pipeline data preprocessing model training evaluation",
    )

    chunks = search_chunks_with_budget(query, k=k, max_tokens=max_tokens, max_per_doc=2)
    if not chunks:
        hits = search_documents_with_metadata(query, k=min(k, 2))
        context = "\n\n".join(hit["content"][: max_tokens * 2] for hit in hits)
        citations = [
            {"doc_id": hit["doc_id"], "title": hit["title"], "score": hit["score"]}
            for hit in hits
        ]
        return context, citations

    context = "\n\n".join(
        f"[{chunk['title']} — {chunk['section']}]\n{chunk['content']}"
        for chunk in chunks
    )
    seen_docs: dict[str, dict] = {}
    for chunk in chunks:
        doc_id = chunk["doc_id"]
        if doc_id not in seen_docs or chunk["score"] > seen_docs[doc_id]["score"]:
            seen_docs[doc_id] = {
                "doc_id": doc_id,
                "title": chunk["title"],
                "score": chunk["score"],
            }
    return context, list(seen_docs.values())


def search_guide_citations(
    query: str,
    k: int = 3,
    max_tokens: int = CHAT_RAG_MAX_TOKENS,
) -> list[dict]:
    """Return lightweight citation metadata plus a compact grounded snippet for chat prompts."""
    chunks = search_chunks_with_budget(query, k=k, max_tokens=max_tokens, max_per_doc=1)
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
