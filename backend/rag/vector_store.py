from collections import Counter
import logging
import math
import re

from config import BASE_DIR

logger = logging.getLogger(__name__)

_TOKEN_RE = re.compile(r"[a-z0-9_]+")
_TAGS_LINE_RE = re.compile(r"^\s*tags\s*:\s*(.+)$", re.IGNORECASE | re.MULTILINE)
_HEADING_SPLIT_RE = re.compile(r"(?m)^(?=##\s+)")
_APPROX_CHARS_PER_TOKEN = 4
_DEFAULT_MAX_CHUNK_CHARS = 1400  # ~350 tokens per chunk
_knowledge_dir = BASE_DIR / "knowledge"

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


def _tokenize(text: str) -> list[str]:
    return _TOKEN_RE.findall(text.lower())


def _estimate_tokens(text: str) -> int:
    return max(1, (len(text) + _APPROX_CHARS_PER_TOKEN - 1) // _APPROX_CHARS_PER_TOKEN)


def _doc_title_from_id(doc_id: str) -> str:
    stem = doc_id.rsplit(".", 1)[0]
    return stem.replace("_", " ").replace("-", " ").title()


def _extract_tags(doc_text: str) -> set[str]:
    match = _TAGS_LINE_RE.search(doc_text[:600])
    if not match:
        return set()
    return set(_tokenize(match.group(1)))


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


def _split_oversized_section(section_text: str, section_title: str, max_chars: int) -> list[tuple[str, str]]:
    """Split a large section along paragraph boundaries without shattering tiny lines."""
    paragraphs = [p.strip() for p in section_text.split("\n\n") if p.strip()]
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
    """Split a markdown/text knowledge guide into compact heading-aligned chunks."""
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
    """Lightweight BM25 knowledge index has zero heavy ML/DB dependencies."""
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
    if not _documents and _knowledge_dir.exists():
        for path in sorted(_knowledge_dir.glob("*.txt")):
            try:
                add_document(path.read_text(encoding="utf-8"), path.name)
            except OSError:
                continue
    return list(_documents.values())


def add_document(doc_text: str, doc_id: str, retry: bool = True) -> None:
    """Index a document and its section chunks in the in-memory BM25 store (idempotent by doc_id)."""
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

    # Index section chunks for budgeted retrieval.
    title = _doc_title_from_id(doc_id)
    chunk_entries: list[dict] = []
    for section_title, chunk_text in _chunk_document(doc_text):
        c_tokens = _tokenize(f"{section_title} {chunk_text}")
        if not c_tokens:
            continue
        tf_map = Counter(c_tokens)
        entry = {
            "doc_id": doc_id,
            "title": title,
            "section": section_title,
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
) -> list[dict]:
    """Return top-scoring section chunks packed inside a strict token budget."""
    if not _documents:
        _load_text_fallback()

    if not _doc_chunks or k <= 0 or max_tokens <= 0:
        return []

    query_tokens = _tokenize(query)
    if not query_tokens:
        return []

    num_chunks = max(1, _total_chunks)
    avg_cl = _total_chunk_length / num_chunks if _total_chunk_length > 0 else 1.0
    k1 = 1.5
    b = 0.75

    # Precompute IDF once per unique query term.
    unique_terms = list(dict.fromkeys(query_tokens))
    term_idf: dict[str, float] = {}
    for term in unique_terms:
        df = _chunk_freq.get(term, 0)
        if df > 0:
            term_idf[term] = math.log(1.0 + (num_chunks - df + 0.5) / (df + 0.5))
        else:
            term_idf[term] = 0.0

    scored: list[tuple[float, dict]] = []
    for chunk_list in _doc_chunks.values():
        for chunk in chunk_list:
            tf_map = chunk["tf_map"]
            tags = chunk["tags"]
            cl = chunk["length"] or 1
            score = 0.0
            for term in unique_terms:
                tf = tf_map.get(term, 0)
                in_tags = term in tags
                if tf == 0 and not in_tags:
                    continue
                idf = term_idf[term] or math.log(1.0 + num_chunks)
                if tf > 0:
                    denom = tf + k1 * (1.0 - b + b * (cl / avg_cl))
                    score += idf * ((tf * (k1 + 1.0)) / denom)
                if in_tags:
                    score += idf * 1.25
            if score > min_score:
                scored.append((score, chunk))

    scored.sort(key=lambda item: item[0], reverse=True)

    selected: list[dict] = []
    doc_counts: dict[str, int] = {}
    tokens_used = 0
    for score, chunk in scored:
        doc_id = chunk["doc_id"]
        if doc_counts.get(doc_id, 0) >= max_per_doc:
            continue
        cost = chunk["tokens_est"]
        if selected and tokens_used + cost > max_tokens:
            continue
        content = chunk["content"]
        if not selected and cost > max_tokens:
            max_chars = max(120, max_tokens * _APPROX_CHARS_PER_TOKEN)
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
        tokens_used += cost
        if len(selected) >= k or tokens_used >= max_tokens:
            break

    return selected


def search_documents_with_metadata(query: str, k: int = 4, retry: bool = True) -> list[dict]:
    """Return top-k knowledge documents with doc_id, title, score, and content ranked by BM25."""
    if not _documents:
        _load_text_fallback()

    if not _documents or k <= 0:
        return []

    query_tokens = _tokenize(query)
    if not query_tokens:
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
        score = 0.0
        for term in query_tokens:
            tf = tf_map.get(term, 0)
            if tf == 0 and term not in tags:
                continue
            df = _doc_freq.get(term, 0)
            idf = math.log(1.0 + (num_docs - df + 0.5) / (df + 0.5))
            if tf > 0:
                denom = tf + k1 * (1.0 - b + b * (dl / avg_dl))
                score += idf * ((tf * (k1 + 1.0)) / denom)
            if term in tags:
                score += idf * 1.5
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
    """Return top-k knowledge documents ranked by BM25 without PyTorch or ChromaDB."""
    return [item["content"] for item in search_documents_with_metadata(query, k=k, retry=retry)]
