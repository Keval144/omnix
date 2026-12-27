from rag.pgvector_store import _format_vector_literal, is_pgvector_enabled, reciprocal_rank_fusion


def test_pgvector_disabled_by_default():
    assert is_pgvector_enabled() is False


def test_format_vector_literal():
    assert _format_vector_literal([1, 0.5, -0.25]) == "[1.000000,0.500000,-0.250000]"


def test_reciprocal_rank_fusion_merges_and_tags_hybrid():
    bm25 = [
        {"doc_id": "a.txt", "title": "A", "section": "Intro", "score": 3.0, "content": "alpha"},
        {"doc_id": "b.txt", "title": "B", "section": "Setup", "score": 2.0, "content": "beta"},
    ]
    vec = [
        {"doc_id": "b.txt", "title": "B", "section": "Setup", "score": 0.91, "content": "beta"},
        {"doc_id": "c.txt", "title": "C", "section": "Eval", "score": 0.85, "content": "gamma"},
    ]
    merged = reciprocal_rank_fusion(bm25, vec, k=3)
    assert len(merged) == 3
    by_doc = {item["doc_id"]: item for item in merged}
    assert by_doc["b.txt"]["source"] == "hybrid"
    assert by_doc["a.txt"]["source"] == "bm25"
    assert by_doc["c.txt"]["source"] == "pgvector"
    assert merged[0]["doc_id"] == "b.txt"
