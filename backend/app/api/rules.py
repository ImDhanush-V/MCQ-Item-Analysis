from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.engine.rules_engine import resolve_rule_hierarchy
from app.models import AssessmentRule

router = APIRouter(prefix="/rules", tags=["rules"])


@router.get("")
def list_rules(subject_code: str = "COMM", db: Session = Depends(get_db)):
    rows = db.query(AssessmentRule).all()
    rules = [
        {
            "id": r.id,
            "rule_id": r.rule_id,
            "name": r.name,
            "description": r.description,
            "category": r.category,
            "tier": r.tier,
            "priority": r.priority,
            "mandatory": r.mandatory,
            "validation_method": r.validation_method,
            "applicable_subject": r.applicable_subject,
            "parameters": r.parameters,
            "version": r.version,
            "is_active": r.is_active,
        }
        for r in rows
    ]
    return {"rules": resolve_rule_hierarchy(rules, subject_code=subject_code)}
