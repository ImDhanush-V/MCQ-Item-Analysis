from __future__ import annotations

import math
import re
from collections import Counter
from typing import Any

from sqlalchemy.orm import Session

from app.models import Document, DocumentChunk, Textbook

STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
    "has", "have", "had", "into", "which", "such", "may", "can", "also", "not",
}

# Prefer active Indian government / ICMR / NMC guidelines over general notes
AUTHORITY_BONUS = {
    "govt_programme": 0.08,
    "indian_guideline": 0.08,
    "icmr": 0.07,
    "nmc_curriculum": 0.06,
    "who": 0.04,
    "textbook": 0.03,
    "faculty_notes": 0.02,
}


def _tokens(text: str) -> list[str]:
    return [w for w in re.findall(r"[a-zA-Z0-9]{2,}", text.lower()) if w not in STOPWORDS]


def _tfidf_cosine_scores(query: str, docs: list[str]) -> list[float]:
    n_docs = len(docs)
    if n_docs == 0:
        return []
    doc_tfs = [Counter(_tokens(d)) for d in docs]
    df: Counter[str] = Counter()
    for tf in doc_tfs:
        for term in tf:
            df[term] += 1

    def idf(term: str) -> float:
        return math.log((1 + n_docs) / (1 + df.get(term, 0))) + 1.0

    q_tf = Counter(_tokens(query))
    q_vec = {t: c * idf(t) for t, c in q_tf.items()}
    q_norm = math.sqrt(sum(v * v for v in q_vec.values())) or 1.0

    scores: list[float] = []
    for tf in doc_tfs:
        d_vec = {t: c * idf(t) for t, c in tf.items()}
        d_norm = math.sqrt(sum(v * v for v in d_vec.values())) or 1.0
        dot = sum(q_vec[t] * d_vec[t] for t in q_vec if t in d_vec)
        scores.append(dot / (q_norm * d_norm))
    return scores


def retrieve_passages(
    db: Session,
    *,
    subject_id: int,
    query: str,
    competency_code: str = "",
    topic_filter: str = "",
    document_ids: list[int] | None = None,
    top_k: int = 5,
    min_score: float = 0.05,
) -> list[dict[str, Any]]:
    """Hybrid TF-IDF cosine + keyword retrieval excluding SUPERSEDED/ARCHIVED sources."""
    stmt = (
        db.query(DocumentChunk, Document, Textbook)
        .join(Document, DocumentChunk.document_id == Document.id)
        .outerjoin(Textbook, Document.textbook_id == Textbook.id)
        .filter(
            DocumentChunk.subject_id == subject_id,
            Document.status == "INDEXED",
            Document.source_status.in_(["ACTIVE", "CONFLICT_FLAGGED"]),
        )
    )
    if document_ids:
        stmt = stmt.filter(Document.id.in_(document_ids))
    if topic_filter:
        stmt = stmt.filter(Document.topic_category == topic_filter)

    rows = stmt.all()
    if not rows:
        return []

    corpus = [chunk.content for chunk, _, _ in rows]
    tfidf_scores = _tfidf_cosine_scores(query, corpus)
    q_tokens = set(_tokens(query))
    results: list[dict[str, Any]] = []

    for idx, (chunk, doc, tb) in enumerate(rows):
        c_tokens = set(_tokens(chunk.content))
        kw_overlap = len(q_tokens & c_tokens) / max(1, len(q_tokens))
        tag_bonus = 0.15 if competency_code and competency_code in (chunk.competency_tags or []) else 0.0
        auth_bonus = AUTHORITY_BONUS.get(doc.source_type, 0.0) if doc.source_status == "ACTIVE" else 0.0
        hybrid_score = float(0.7 * tfidf_scores[idx] + 0.3 * kw_overlap + tag_bonus + auth_bonus)

        if hybrid_score >= min_score:
            results.append({
                "chunk_id": chunk.id,
                "document_id": doc.id,
                "document_name": doc.filename,
                "book_title": tb.title if tb else doc.filename,
                "issuing_authority": tb.issuing_authority if tb else "",
                "effective_date": tb.effective_date if tb else "",
                "source_type": doc.source_type,
                "source_status": doc.source_status,
                "conflict_note": doc.conflict_note,
                "chapter": chunk.chapter,
                "section": chunk.section,
                "topic": chunk.topic,
                "page_number": chunk.page_number,
                "content": chunk.content,
                "score": round(hybrid_score, 4),
            })

    results.sort(key=lambda r: r["score"], reverse=True)
    return results[:top_k]
