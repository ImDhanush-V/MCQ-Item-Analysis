from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.engine.blueprint_engine import validate_blueprint
from app.engine.calc_engine import (
    compute_biostatistics_ci,
    compute_cohort_or_case_control,
    compute_demography_indicator,
    compute_screening_2x2,
)
from app.models import Competency, Subject
from app.services.generation_service import generate_and_persist_mcqs

router = APIRouter(prefix="/generation", tags=["generation"])


class BlueprintRequest(BaseModel):
    total_questions: int = 10
    cognitive_pct: dict[str, int]
    difficulty_pct: dict[str, int]
    competency_weights: dict[str, int]


@router.post("/blueprint/validate")
def check_blueprint(req: BlueprintRequest):
    res = validate_blueprint(
        req.total_questions,
        req.cognitive_pct,
        req.difficulty_pct,
        req.competency_weights,
    )
    return {
        "valid": res.valid,
        "errors": res.errors,
        "cognitive_counts": res.cognitive_counts,
        "difficulty_counts": res.difficulty_counts,
        "competency_counts": res.competency_counts,
    }


class CalcRequest(BaseModel):
    calc_type: str  # screening_2x2 | cohort | case_control | demography | biostatistics_ci
    params: dict[str, Any]


@router.post("/calculate")
def verify_calculation(req: CalcRequest):
    """Deterministic Python math verifier for Community Medicine questions."""
    p = req.params
    try:
        if req.calc_type == "screening_2x2":
            return compute_screening_2x2(int(p["tp"]), int(p["fp"]), int(p["fn"]), int(p["tn"]))
        if req.calc_type in ("cohort", "case_control"):
            return compute_cohort_or_case_control(
                int(p["a"]), int(p["b"]), int(p["c"]), int(p["d"]),
                study_design=req.calc_type,
                period=str(p.get("period", "1 year")),
            )
        if req.calc_type == "demography":
            return compute_demography_indicator(
                int(p["numerator"]), int(p["denominator"]),
                indicator=str(p.get("indicator", "IMR")),
                period=str(p.get("period", "1 calendar year")),
            )
        if req.calc_type == "biostatistics_ci":
            return compute_biostatistics_ci(float(p["mean"]), float(p["sd"]), int(p["n"]))
        raise ValueError(f"Unknown calculation type: {req.calc_type}")
    except (KeyError, ValueError, TypeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


class GenerateRequest(BaseModel):
    subject_code: str = "COMM"
    competency_id: int
    cognitive_level: str = "Application"
    difficulty: str = "Moderate"
    question_type: str = "Epidemiological application"
    n_questions: int = 1
    n_options: int = 4
    document_ids: list[int] | None = None
    faculty_instructions: str = ""
    calculation_result: dict[str, Any] | None = None
    provider_override: str | None = None


@router.post("/run")
async def run_generation(req: GenerateRequest, db: Session = Depends(get_db)):
    subj = db.query(Subject).filter(Subject.code == req.subject_code).first()
    if not subj:
        raise HTTPException(status_code=404, detail="Subject not found")
    comp = db.get(Competency, req.competency_id)
    if not comp:
        raise HTTPException(status_code=404, detail="Competency not found")
    if not comp.mcq_assessable:
        raise HTTPException(
            status_code=400,
            detail=f"Competency {comp.official_code} ({comp.domain} / {comp.nmc_level}) is marked non-MCQ assessable (OSCE/practical skill). Select a Knowledge / Knows / Knows How competency.",
        )

    try:
        result = await generate_and_persist_mcqs(
            db,
            subject=subj,
            competency=comp,
            cognitive_level=req.cognitive_level,
            difficulty=req.difficulty,
            question_type=req.question_type,
            n_questions=max(1, min(5, req.n_questions)),
            n_options=max(4, min(5, req.n_options)),
            document_ids=req.document_ids,
            faculty_instructions=req.faculty_instructions,
            calculation_result=req.calculation_result,
            user_id=None,
            provider_override=req.provider_override,
        )
        return result
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
