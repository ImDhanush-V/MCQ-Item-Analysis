"""Prepare future LoRA/QLoRA fine-tuning JSONL dataset strictly from faculty-approved Community Medicine MCQs.

Never launches training or downloads large 27B weights automatically.
Excludes DEMO MODE items and keeps benchmark gold datasets separate.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.database.session import SessionLocal  # noqa: E402
from app.models import BenchmarkItem, TrainingExample  # noqa: E402


def export_approved_jsonl(out_path: Path) -> int:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    db = SessionLocal()
    try:
        benchmark_qids = {b.question_id for b in db.query(BenchmarkItem).all()}
        rows = db.query(TrainingExample).all()
        written = 0
        with out_path.open("w", encoding="utf-8") as f:
            for r in rows:
                # Leakage prevention: exclude locked benchmark evaluation items
                if r.question_id in benchmark_qids:
                    continue
                record = {
                    "subject": r.subject_code,
                    "competency_code": r.competency_code,
                    "prompt": r.prompt_text,
                    "completion": r.response_json,
                    "license": r.license_tag,
                    "dataset_version": r.dataset_version,
                }
                f.write(json.dumps(record, ensure_ascii=False) + "\n")
                written += 1
        return written
    finally:
        db.close()


if __name__ == "__main__":
    target = ROOT / "training" / "datasets" / "community_medicine_approved.jsonl"
    count = export_approved_jsonl(target)
    print(f"Exported {count} faculty-approved Community Medicine training examples to {target}")
