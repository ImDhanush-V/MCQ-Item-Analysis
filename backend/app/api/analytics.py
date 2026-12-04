from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.core.cache import api_cache
from app.core.config import get_settings
from app.database.session import get_db
from app.models import Competency, Document, Question, Subject
from app.providers.factory import get_llm_provider

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/dashboard")
def dashboard_metrics(db: Session = Depends(get_db)):
    cached = api_cache.get("analytics:dashboard")
    if cached is not None:
        return cached

    settings = get_settings()
    prov = get_llm_provider(None, settings).status()

    doc_stats = db.query(
        func.count(Document.id),
        func.coalesce(func.sum(case((Document.status == "INDEXED", 1), else_=0)), 0),
    ).one()

    comp_stats = db.query(
        func.count(Competency.id),
        func.coalesce(func.sum(case((Competency.verification_status == "VERIFIED", 1), else_=0)), 0),
    ).one()

    q_stats = db.query(
        func.count(Question.id),
        func.coalesce(func.sum(case((Question.status == "PENDING_FACULTY_REVIEW", 1), else_=0)), 0),
        func.coalesce(func.sum(case((Question.status == "FACULTY_APPROVED", 1), else_=0)), 0),
        func.coalesce(func.sum(case((Question.status == "REJECTED", 1), else_=0)), 0),
    ).one()

    active_subjects = [s[0] for s in db.query(Subject.name).filter(Subject.is_active.is_(True)).all()]

    payload = {
        "uploaded_books": int(doc_stats[0] or 0),
        "indexed_documents": int(doc_stats[1] or 0),
        "total_competencies": int(comp_stats[0] or 0),
        "verified_competencies": int(comp_stats[1] or 0),
        "generated_mcqs": int(q_stats[0] or 0),
        "pending_review": int(q_stats[1] or 0),
        "approved_questions": int(q_stats[2] or 0),
        "rejected_questions": int(q_stats[3] or 0),
        "active_subjects": active_subjects,
        "model_status": prov.__dict__,
    }
    return api_cache.set("analytics:dashboard", payload, ttl_seconds=15.0)
