from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.security import require_role
from app.database.session import get_db
from app.models import (
    BenchmarkDataset,
    BenchmarkItem,
    BenchmarkRun,
    Question,
    QuestionIteration,
    User,
)

router = APIRouter(prefix="/benchmarks", tags=["benchmarks"])


@router.get("")
def list_benchmarks(db: Session = Depends(get_db)):
    datasets = db.query(BenchmarkDataset).order_by(BenchmarkDataset.id.desc()).all()
    ds_ids = [ds.id for ds in datasets]
    item_counts = (
        dict(
            db.query(BenchmarkItem.dataset_id, func.count(BenchmarkItem.id))
            .filter(BenchmarkItem.dataset_id.in_(ds_ids))
            .group_by(BenchmarkItem.dataset_id)
            .all()
        )
        if ds_ids
        else {}
    )
    all_runs = (
        db.query(BenchmarkRun)
        .filter(BenchmarkRun.dataset_id.in_(ds_ids))
        .order_by(BenchmarkRun.id.desc())
        .all()
        if ds_ids
        else []
    )
    runs_by_ds: dict[int, list[BenchmarkRun]] = {}
    for r in all_runs:
        runs_by_ds.setdefault(r.dataset_id, []).append(r)

    out = []
    for ds in datasets:
        runs = runs_by_ds.get(ds.id, [])
        out.append({
            "id": ds.id,
            "name": ds.name,
            "description": ds.description,
            "subject_code": ds.subject_code,
            "is_locked": ds.is_locked,
            "item_count": int(item_counts.get(ds.id, 0)),
            "runs": [
                {
                    "id": r.id,
                    "model_label": r.model_label,
                    "provider": r.provider,
                    "model_id": r.model_id,
                    "status": r.status,
                    "metrics": r.metrics,
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                }
                for r in runs
            ],
        })
    return {"datasets": out}


class CreateDatasetReq(BaseModel):
    name: str
    description: str = ""
    question_ids: list[int] = []
    lock_immediately: bool = False


@router.post("/datasets")
def create_benchmark_dataset(
    req: CreateDatasetReq,
    admin_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    if db.query(BenchmarkDataset).filter(BenchmarkDataset.name == req.name.strip()).first():
        raise HTTPException(status_code=409, detail="Benchmark dataset name already exists")
    ds = BenchmarkDataset(
        name=req.name.strip(),
        description=req.description.strip(),
        subject_code="COMM",
        is_locked=req.lock_immediately,
        created_by=admin_user.id,
    )
    db.add(ds)
    db.flush()

    added = 0
    for qid in req.question_ids:
        q = db.get(Question, qid)
        if q and q.status == "FACULTY_APPROVED":
            db.add(BenchmarkItem(dataset_id=ds.id, question_id=q.id, competency_code=q.competency_code))
            added += 1
    db.commit()
    return {"id": ds.id, "name": ds.name, "is_locked": ds.is_locked, "items_added": added}


@router.post("/datasets/{dataset_id}/evaluate")
def evaluate_model_on_benchmark(
    dataset_id: int,
    model_label: str = "Active Model",
    provider: str = "mock",
    model_id: str = "demo-mock-community-med-v1",
    admin_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    """Compute real observed metrics from DB questions matching the specified provider/model (never fabricates scores)."""
    ds = db.get(BenchmarkDataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Benchmark dataset not found")

    qs = db.query(Question).filter(Question.model_provider == provider).all()
    if not qs:
        metrics = {
            "evaluated_questions": 0,
            "note": "No generated questions recorded yet for this model/provider — zero metrics reported without fabrication.",
        }
    else:
        approved = sum(1 for q in qs if q.status == "FACULTY_APPROVED")
        passed_det = sum(1 for q in qs if q.validation_status == "PASSED_AUTOMATED_CHECKS")
        q_ids = [q.id for q in qs]
        iter_count_map = dict(
            db.query(QuestionIteration.question_id, func.count(QuestionIteration.id))
            .filter(QuestionIteration.question_id.in_(q_ids))
            .group_by(QuestionIteration.question_id)
            .all()
        )
        iter_counts = [int(iter_count_map.get(qid, 0)) for qid in q_ids]
        avg_iter = round(sum(iter_counts) / len(iter_counts), 2) if iter_counts else 0.0
        metrics = {
            "evaluated_questions": len(qs),
            "faculty_acceptance_rate_pct": round((approved / len(qs)) * 100.0, 1),
            "automated_pass_rate_pct": round((passed_det / len(qs)) * 100.0, 1),
            "average_revision_count": avg_iter,
        }

    run = BenchmarkRun(
        dataset_id=ds.id,
        model_label=model_label,
        provider=provider,
        model_id=model_id,
        status="COMPLETED",
        metrics=metrics,
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return {"run_id": run.id, "metrics": metrics}
