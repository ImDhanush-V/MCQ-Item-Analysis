from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload

from app.core.security import require_role
from app.database.session import get_db
from app.models import (
    AuditLog,
    QualityCriterion,
    QualityPolicy,
    QuestionIteration,
    SystemConfig,
    User,
)

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/quality-policy")
def get_quality_policies(db: Session = Depends(get_db)):
    policies = db.query(QualityPolicy).options(joinedload(QualityPolicy.criteria)).order_by(QualityPolicy.id.desc()).all()
    return {
        "policies": [
            {
                "id": p.id,
                "name": p.name,
                "version": p.version,
                "status": p.status,
                "overall_pass_score": p.overall_pass_score,
                "notes": p.notes,
                "criteria": [
                    {
                        "id": c.id,
                        "criterion_id": c.criterion_id,
                        "name": c.name,
                        "description": c.description,
                        "weightage": c.weightage,
                        "min_threshold": c.min_threshold,
                        "failure_type": c.failure_type,
                        "validation_method": c.validation_method,
                        "mandatory": c.mandatory,
                        "version": c.version,
                        "is_active": c.is_active,
                    }
                    for c in sorted(p.criteria, key=lambda x: x.criterion_id)
                ],
            }
            for p in policies
        ]
    }


class CriterionUpdate(BaseModel):
    weightage: float | None = None
    min_threshold: float | None = None
    failure_type: str | None = None
    mandatory: bool | None = None
    is_active: bool | None = None


@router.put("/quality-policy/criteria/{crit_pk}")
def update_criterion(
    crit_pk: int,
    req: CriterionUpdate,
    admin_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    c = db.get(QualityCriterion, crit_pk)
    if not c:
        raise HTTPException(status_code=404, detail="Criterion not found")
    if req.weightage is not None:
        c.weightage = req.weightage
    if req.min_threshold is not None:
        c.min_threshold = req.min_threshold
    if req.failure_type in ("HARD_FAIL", "SOFT_FAIL"):
        c.failure_type = req.failure_type
    if req.mandatory is not None:
        c.mandatory = req.mandatory
    if req.is_active is not None:
        c.is_active = req.is_active
    db.add(AuditLog(user_id=admin_user.id, action="QUALITY_CRITERION_UPDATED", entity_type="quality_criterion", entity_id=str(c.id)))
    db.commit()
    return {"id": c.id, "criterion_id": c.criterion_id, "min_threshold": c.min_threshold, "failure_type": c.failure_type}


@router.post("/quality-policy/{policy_id}/activate")
def activate_quality_policy(
    policy_id: int,
    admin_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    policy = db.get(QualityPolicy, policy_id)
    if not policy:
        raise HTTPException(status_code=404, detail="Quality policy not found")
    for other in db.query(QualityPolicy).filter(QualityPolicy.status == "ACTIVE").all():
        other.status = "ARCHIVED"
    policy.status = "ACTIVE"
    policy.activated_by = admin_user.id
    db.add(AuditLog(user_id=admin_user.id, action="QUALITY_POLICY_ACTIVATED", entity_type="quality_policy", entity_id=str(policy.id)))
    db.commit()
    return {"id": policy.id, "status": policy.status}


@router.get("/iteration-settings")
def get_iteration_settings(db: Session = Depends(get_db)):
    row = db.get(SystemConfig, "iteration_settings")
    return row.value if row else {"max_iterations": 3, "critic_provider": "", "critic_model_id": ""}


class IterationSettingsUpdate(BaseModel):
    max_iterations: int
    critic_provider: str = ""
    critic_model_id: str = ""


@router.put("/iteration-settings")
def update_iteration_settings(
    req: IterationSettingsUpdate,
    admin_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    if req.max_iterations < 1 or req.max_iterations > 10:
        raise HTTPException(status_code=400, detail="max_iterations must be between 1 and 10")
    row = db.get(SystemConfig, "iteration_settings")
    payload = {
        "max_iterations": req.max_iterations,
        "critic_provider": req.critic_provider.strip(),
        "critic_model_id": req.critic_model_id.strip(),
    }
    if not row:
        row = SystemConfig(key="iteration_settings", value=payload)
        db.add(row)
    else:
        row.value = payload
    db.add(AuditLog(user_id=admin_user.id, action="ITERATION_SETTINGS_UPDATED", entity_type="system_config", entity_id="iteration_settings", details=payload))
    db.commit()
    return payload


@router.get("/iterations/{question_id}")
def get_question_iterations(question_id: int, db: Session = Depends(get_db)):
    rows = (
        db.query(QuestionIteration)
        .filter(QuestionIteration.question_id == question_id)
        .order_by(QuestionIteration.iteration_number)
        .all()
    )
    return {
        "question_id": question_id,
        "iterations": [
            {
                "iteration_number": r.iteration_number,
                "stage_snapshot": r.stage_snapshot,
                "critic_findings": r.critic_findings,
                "weaknesses": r.weaknesses,
                "revision_instructions": r.revision_instructions,
                "deterministic_checks": r.deterministic_checks,
                "criterion_scores": r.criterion_scores,
                "gate_decision": r.gate_decision,
                "generator_model": r.generator_model,
                "critic_model": r.critic_model,
                "critic_independent": r.critic_independent,
                "prompt_version": r.prompt_version,
                "ruleset_version": r.ruleset_version,
                "policy_version": r.policy_version,
                "policy_status": r.policy_status,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }
