from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.database.session import get_db
from app.models import Competency, Document, Question, Subject
from app.providers.factory import get_llm_provider

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/dashboard")
def dashboard_metrics(db: Session = Depends(get_db)):
    settings = get_settings()
    prov = get_llm_provider(None, settings).status()
    return {
        "uploaded_books": db.query(Document).count(),
        "indexed_documents": db.query(Document).filter(Document.status == "INDEXED").count(),
        "total_competencies": db.query(Competency).count(),
        "verified_competencies": db.query(Competency).filter(Competency.verification_status == "VERIFIED").count(),
        "generated_mcqs": db.query(Question).count(),
        "pending_review": db.query(Question).filter(Question.status == "PENDING_FACULTY_REVIEW").count(),
        "approved_questions": db.query(Question).filter(Question.status == "FACULTY_APPROVED").count(),
        "rejected_questions": db.query(Question).filter(Question.status == "REJECTED").count(),
        "active_subjects": [s.name for s in db.query(Subject).filter(Subject.is_active.is_(True)).all()],
        "model_status": prov.__dict__,
    }
