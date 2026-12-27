from collections import Counter
import logging
import math
import re

from config import BASE_DIR

logger = logging.getLogger(__name__)

_TOKEN_RE = re.compile(r"[a-z0-9_]+")
_knowledge_dir = BASE_DIR / "knowledge"

_documents: dict[str, str] = {}
_doc_tokens: dict[str, Counter[str]] = {}
_doc_lengths: dict[str, int] = {}
_doc_freq: Counter[str] = Counter()


def _tokenize(text: str) -> list[str]:
    return _TOKEN_RE.findall(text.lower())


def is_vector_store_available() -> bool:
    """Lightweight BM25 knowledge index has zero heavy ML/DB dependencies."""
    return True


def reset_vector_store() -> None:
    _documents.clear()
    _doc_tokens.clear()
    _doc_lengths.clear()
    _doc_freq.clear()


def _load_text_fallback() -> list[str]:
    if not _documents and _knowledge_dir.exists():
        for path in sorted(_knowledge_dir.glob("*.txt")):
            try:
                add_document(path.read_text(encoding="utf-8"), path.name)
            except OSError:
                continue
    return list(_documents.values())


def add_document(doc_text: str, doc_id: str, retry: bool = True) -> None:
    """Index a document in the lightweight in-memory BM25 store (idempotent by doc_id)."""
    if doc_id in _doc_tokens:
        for token in _doc_tokens[doc_id]:
            _doc_freq[token] = max(0, _doc_freq[token] - 1)
            if _doc_freq[token] == 0:
                del _doc_freq[token]

    tokens = _tokenize(doc_text)
    counts = Counter(tokens)

    _documents[doc_id] = doc_text
    _doc_tokens[doc_id] = counts
    _doc_lengths[doc_id] = len(tokens)
    for token in counts:
        _doc_freq[token] += 1


def search_documents(query: str, k: int = 4, retry: bool = True) -> list[str]:
    """Return top-k knowledge documents ranked by BM25 without PyTorch or ChromaDB."""
    if not _documents:
        _load_text_fallback()

    if not _documents or k <= 0:
        return []

    query_tokens = _tokenize(query)
    if not query_tokens:
        return list(_documents.values())[:k]

    num_docs = len(_documents)
    avg_dl = sum(_doc_lengths.values()) / max(1, num_docs)
    k1 = 1.5
    b = 0.75

    scores: list[tuple[float, str]] = []
    for doc_id, tf_map in _doc_tokens.items():
        dl = _doc_lengths[doc_id] or 1
        score = 0.0
        for term in query_tokens:
            tf = tf_map.get(term, 0)
            if tf == 0:
                continue
            df = _doc_freq.get(term, 0)
            idf = math.log(1.0 + (num_docs - df + 0.5) / (df + 0.5))
            denom = tf + k1 * (1.0 - b + b * (dl / avg_dl))
            score += idf * ((tf * (k1 + 1.0)) / denom)
        scores.append((score, doc_id))

    scores.sort(key=lambda item: item[0], reverse=True)
    return [_documents[doc_id] for _, doc_id in scores[:k]]
