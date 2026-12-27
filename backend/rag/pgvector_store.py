"""Optional pgvector semantic search adapter with BM25 Reciprocal Rank Fusion.

Enabled only when ``PGVECTOR_ENABLED=true`` and the PostgreSQL ``vector``
extension + table exist. Falls back silently to the in-memory BM25 index
when disabled, unconfigured, or unreachable.
"""

from __future__ import annotations

import logging
import re
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from config import get_settings
from llm.iflow_client import get_async_http_client

logger = logging.getLogger(__name__)

_SAFE_TABLE_RE = re.compile(r"^[a-zA-Z_][a-zA-Z0-9_]*$")


def is_pgvector_enabled() -> bool:
    settings = get_settings()
    return bool(settings.pgvector_enabled and _SAFE_TABLE_RE.match(settings.pgvector_table))


def _format_vector_literal(embedding: list[float]) -> str:
    return "[" + ",".join(f"{float(v):.6f}" for v in embedding) + "]"


async def embed_query_text(query: str) -> list[float] | None:
    """Request a query embedding from an OpenAI-compatible embeddings endpoint."""
    settings = get_settings()
    if not settings.pgvector_enabled or not settings.iflow_api_key:
        return None
    url = settings.embedding_api_url
    if not url:
        return None
    try:
        client = await get_async_http_client()
        resp = await client.post(
            url,
            headers={"Authorization": f"Bearer {settings.iflow_api_key}"},
            json={"model": settings.embedding_model, "input": query[:4000]},
            timeout=10.0,
        )
        resp.raise_for_status()
        payload = resp.json()
        data = payload.get("data") or []
        if data and isinstance(data[0], dict) and isinstance(data[0].get("embedding"), list):
            return [float(x) for x in data[0]["embedding"]]
    except Exception as exc:
        logger.warning("pgvector embedding request failed, falling back to BM25: %s", exc)
    return None


async def search_pgvector_chunks(
    session: AsyncSession,
    query_embedding: list[float],
    *,
    project_id: UUID | None = None,
    k: int = 4,
) -> list[dict[str, Any]]:
    """Query PostgreSQL pgvector cosine similarity; returns [] on any failure."""
    settings = get_settings()
    if not is_pgvector_enabled() or not query_embedding or k <= 0:
        return []

    table = settings.pgvector_table
    vector_literal = _format_vector_literal(query_embedding)
    sql = (
        f"SELECT doc_id, title, section, content, "
        f"1 - (embedding <=> CAST(:vec AS vector)) AS score "
        f"FROM {table} "
        f"WHERE (:project_id IS NULL OR project_id IS NULL OR project_id = :project_id) "
        f"ORDER BY embedding <=> CAST(:vec AS vector) ASC "
        f"LIMIT :limit"
    )
    try:
        result = await session.execute(
            text(sql),
            {
                "vec": vector_literal,
                "project_id": str(project_id) if project_id else None,
                "limit": max(1, min(k, 20)),
            },
        )
        rows = result.mappings().all()
        return [
            {
                "doc_id": str(row["doc_id"]),
                "title": str(row["title"] or row["doc_id"]),
                "section": str(row["section"] or "Overview"),
                "score": round(float(row["score"] or 0.0), 4),
                "content": str(row["content"] or ""),
                "source": "pgvector",
            }
            for row in rows
        ]
    except Exception as exc:
        logger.warning("pgvector query failed, falling back to BM25: %s", exc)
        return []


def reciprocal_rank_fusion(
    bm25_results: list[dict[str, Any]],
    vector_results: list[dict[str, Any]],
    *,
    k: int = 4,
    rrf_k: int = 60,
) -> list[dict[str, Any]]:
    """Merge BM25 and vector chunk rankings using Reciprocal Rank Fusion."""
    scores: dict[tuple[str, str], float] = {}
    items: dict[tuple[str, str], dict[str, Any]] = {}

    for rank, item in enumerate(bm25_results):
        key = (str(item.get("doc_id", "")), str(item.get("section", "Overview")))
        scores[key] = scores.get(key, 0.0) + 1.0 / (rrf_k + rank + 1)
        items.setdefault(key, {**item, "source": item.get("source", "bm25")})

    for rank, item in enumerate(vector_results):
        key = (str(item.get("doc_id", "")), str(item.get("section", "Overview")))
        scores[key] = scores.get(key, 0.0) + 1.0 / (rrf_k + rank + 1)
        if key in items:
            items[key]["source"] = "hybrid"
        else:
            items[key] = {**item, "source": "pgvector"}

    ranked = sorted(scores.items(), key=lambda pair: pair[1], reverse=True)
    merged: list[dict[str, Any]] = []
    for key, rrf_score in ranked[: max(1, k)]:
        entry = dict(items[key])
        entry["rrf_score"] = round(rrf_score, 6)
        merged.append(entry)
    return merged
