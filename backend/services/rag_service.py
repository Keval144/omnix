from rag.vector_store import search_documents, search_documents_with_metadata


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


def retrieve_ml_context(dataset_info: dict) -> str:
    context, _ = retrieve_ml_context_with_citations(dataset_info)
    return context


def retrieve_ml_context_with_citations(
    dataset_info: dict,
    k: int = 6,
) -> tuple[str, list[dict]]:
    problem = dataset_info.get("problem_type", "classification")
    domain = dataset_info.get("domain", "tabular")

    query_key = (problem, domain)
    query = RAG_QUERIES.get(
        query_key,
        f"{problem} {domain} machine learning pipeline data preprocessing model training evaluation",
    )

    hits = search_documents_with_metadata(query, k=k)
    context = "\n".join(hit["content"] for hit in hits)
    citations = [
        {"doc_id": hit["doc_id"], "title": hit["title"], "score": hit["score"]}
        for hit in hits
    ]
    return context, citations


def search_guide_citations(query: str, k: int = 3) -> list[dict]:
    """Return lightweight citation metadata for guides matching a chat prompt."""
    hits = search_documents_with_metadata(query, k=k)
    return [
        {"doc_id": hit["doc_id"], "title": hit["title"], "score": hit["score"]}
        for hit in hits
        if hit["score"] > 0
    ]