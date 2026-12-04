from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.core.cache import api_cache
from app.database.session import get_db
from app.models import AuditLog, FacultyReview, Question, QuestionOption, QuestionVersion, TrainingExample
from app.services.export_service import serialize_question

router = APIRouter(prefix="/questions", tags=["questions"])


@router.get("")
def list_questions(
    status: str = "",
    competency_code: str = "",
    search: str = "",
    page: int = 1,
    limit: int = 25,
    db: Session = Depends(get_db),
):
    safe_page = max(1, page)
    safe_limit = max(1, min(limit, 100))

    base_q = db.query(Question)
    if status:
        base_q = base_q.filter(Question.status == status)
    if competency_code:
        base_q = base_q.filter(Question.competency_code == competency_code)
    if search.strip():
        needle = f"%{search.strip()}%"
        base_q = base_q.filter(
            or_(
                Question.question_stem.ilike(needle),
                Question.competency_code.ilike(needle),
                Question.topic.ilike(needle),
            )
        )

    total = base_q.count()
    rows = (
        base_q.options(
            joinedload(Question.options),
            joinedload(Question.sources),
            joinedload(Question.validations),
            joinedload(Question.versions),
        )
        .order_by(Question.created_at.desc())
        .offset((safe_page - 1) * safe_limit)
        .limit(safe_limit)
        .all()
    )
    return {"total": total, "page": safe_page, "limit": safe_limit, "questions": [serialize_question(r) for r in rows]}


class QuestionEditRequest(BaseModel):
    question_stem: str
    options: list[dict[str, str]]
    correct_option_id: str
    explanation: str
    change_summary: str = "Faculty edit"


@router.put("/{question_id}")
def edit_question(question_id: int, req: QuestionEditRequest, db: Session = Depends(get_db)):
    q = db.get(Question, question_id)
    if not q:
        raise HTTPException(status_code=404, detail="Question not found")
    q.question_stem = req.question_stem.strip()
    q.correct_option_id = req.correct_option_id.strip().upper()
    q.explanation = req.explanation.strip()

    db.query(QuestionOption).filter(QuestionOption.question_id == q.id).delete()
    for o in req.options:
        db.add(QuestionOption(question_id=q.id, option_id=o["option_id"].upper(), text=o["text"].strip()))

    next_ver = (db.query(QuestionVersion).filter(QuestionVersion.question_id == q.id).count()) + 1
    db.add(QuestionVersion(
        question_id=q.id,
        version_number=next_ver,
        change_summary=req.change_summary,
        snapshot={
            "question_stem": q.question_stem,
            "options": req.options,
            "correct_option_id": q.correct_option_id,
            "explanation": q.explanation,
        },
    ))
    db.add(AuditLog(action="QUESTION_EDITED", entity_type="question", entity_id=str(q.id), details={"version": next_ver}))
    db.commit()
    return {"id": q.id, "version": next_ver}


class ReviewDecisionRequest(BaseModel):
    decision: str  # FACULTY_APPROVED | REJECTED | NEEDS_REVISION
    comments: str = ""


@router.post("/{question_id}/review")
def review_question(question_id: int, req: ReviewDecisionRequest, db: Session = Depends(get_db)):
    q = db.query(Question).options(joinedload(Question.options)).filter(Question.id == question_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Question not found")
    if req.decision not in ("FACULTY_APPROVED", "REJECTED", "NEEDS_REVISION"):
        raise HTTPException(status_code=400, detail="Invalid review decision")

    q.status = req.decision
    db.add(FacultyReview(question_id=q.id, decision=req.decision, comments=req.comments))
    db.add(AuditLog(action=f"REVIEW_{req.decision}", entity_type="question", entity_id=str(q.id), details={"comments": req.comments}))

    # Only faculty-approved non-demo items enter future training dataset candidates automatically
    if req.decision == "FACULTY_APPROVED" and not q.is_demo_generated:
        if not db.query(TrainingExample).filter(TrainingExample.question_id == q.id).first():
            db.add(TrainingExample(
                question_id=q.id,
                subject_code="COMM",
                competency_code=q.competency_code,
                prompt_text=f"Generate MCQ for {q.competency_code} ({q.cognitive_level}, {q.difficulty})",
                response_json={
                    "question_stem": q.question_stem,
                    "options": [{"option_id": o.option_id, "text": o.text} for o in q.options],
                    "correct_option_id": q.correct_option_id,
                    "explanation": q.explanation,
                },
            ))

    db.commit()
    api_cache.invalidate_prefix("analytics:")
    return {"id": q.id, "status": q.status}
