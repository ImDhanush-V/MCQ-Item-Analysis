from __future__ import annotations

import os
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException, UploadFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

TEST_DB = ROOT / "tests" / "test_medqgen.db"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"
os.environ["MODEL_PROVIDER"] = "mock"

from app.api.admin import (  # noqa: E402
    CriterionUpdate,
    activate_quality_policy,
    get_quality_policies,
    get_question_iterations,
    update_criterion,
)
from app.api.auth import LoginRequest, login  # noqa: E402
from app.api.benchmarks import CreateDatasetReq, create_benchmark_dataset, evaluate_model_on_benchmark  # noqa: E402
from app.api.competencies import list_competencies, list_topics, verify_competency  # noqa: E402
from app.api.documents import SearchRequest, load_sample_community_medicine, search_chunks, upload_central_document  # noqa: E402
from app.api.exports import download_export  # noqa: E402
from app.api.generation import BlueprintRequest, CalcRequest, GenerateRequest, check_blueprint, run_generation, verify_calculation  # noqa: E402
from app.api.models import model_status  # noqa: E402
from app.api.questions import QuestionEditRequest, ReviewDecisionRequest, edit_question, list_questions, review_question  # noqa: E402
from app.core.security import decode_access_token, require_role  # noqa: E402
from app.database.base import Base  # noqa: E402
from app.database.seed import seed_initial_data  # noqa: E402
from app.database.session import SessionLocal, engine  # noqa: E402
from app.models import User  # noqa: E402


def run_sync_coro(coro):
    """Step an async coroutine without creating a ProactorEventLoop socketpair."""
    try:
        coro.send(None)
    except StopIteration as stop:
        return stop.value
    raise AssertionError("Coroutine unexpectedly yielded")


class _FakeUploadFile:
    def __init__(self, filename: str, data: bytes):
        self.filename = filename
        self._data = data

    async def read(self) -> bytes:
        return self._data


def test_full_community_medicine_workflow():
    if TEST_DB.exists():
        TEST_DB.unlink()

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)

        # 1. Model status & dual API key separation
        st = model_status()
        assert st["active_provider"]["is_demo"] is True
        assert "dual_api_keys" in st

        # 2. Auth & RBAC enforcement
        fac_res = login(LoginRequest(email="faculty@medqgen.local", password="medqgen123"), db)
        adm_res = login(LoginRequest(email="admin@medqgen.local", password="admin123"), db)
        fac_payload = decode_access_token(fac_res["access_token"])
        adm_payload = decode_access_token(adm_res["access_token"])
        fac_user = db.get(User, int(fac_payload["sub"]))
        adm_user = db.get(User, int(adm_payload["sub"]))
        assert fac_user and adm_user

        admin_guard = require_role("admin")
        with pytest.raises(HTTPException) as exc_rbac:
            admin_guard(fac_user)
        assert exc_rbac.value.status_code == 403
        assert admin_guard(adm_user).role == "admin"

        # 3. Admin-only Central Knowledge Repository upload & Sample Community Medicine repo
        adm_doc = run_sync_coro(
            upload_central_document(
                file=_FakeUploadFile(
                    "ntep_guideline.txt",
                    b"NTEP Technical Guideline 2024: CBNAAT is the preferred initial molecular diagnostic test for presumptive pulmonary tuberculosis.",
                ),
                subject_code="COMM",
                source_type="govt_programme",
                book_title="NTEP Technical Operational Guideline",
                author="Central TB Division",
                issuing_authority="MoHFW India",
                edition="2024",
                publication_date="2024-01-01",
                effective_date="2024-01-01",
                last_reviewed_date="2026-12-02",
                license_permission="Govt Public Health Guidance",
                topic="National health programmes",
                supersedes_document_id=None,
                admin_user=adm_user,
                db=db,
            )
        )
        assert adm_doc["status"] == "INDEXED"

        sample_doc = load_sample_community_medicine(db)
        assert sample_doc["status"] == "INDEXED"

        # 4. 20 Community Medicine topics + RAG search
        topics = list_topics(subject_code="COMM", db=db)["topics"]
        assert len(topics) == 20

        hits = search_chunks(SearchRequest(query="Sensitivity specificity screening 2x2", subject_code="COMM"), db=db)["results"]
        assert len(hits) >= 1

        # 5. Competencies verification (all 136 official NMC CM records) & non-MCQ guard
        comps = list_competencies(subject_code="COMM", db=db)["competencies"]
        assert len(comps) == 136
        scr_comp = next(c for c in comps if c["official_code"] == "CM7.5")
        comm_only_comp = next(c for c in comps if not c["mcq_assessable"])
        assert verify_competency(scr_comp["id"], db=db)["verification_status"] == "VERIFIED"

        with pytest.raises(HTTPException) as exc_non_mcq:
            run_sync_coro(
                run_generation(
                    GenerateRequest(subject_code="COMM", competency_id=comm_only_comp["id"], n_questions=1, n_options=4),
                    db=db,
                )
            )
        assert exc_non_mcq.value.status_code == 400

        # 6. Deterministic 2x2 Screening Calculation + Blueprint Check
        calc_data = verify_calculation(CalcRequest(calc_type="screening_2x2", params={"tp": 80, "fp": 20, "fn": 20, "tn": 180}))
        assert calc_data["metrics"]["sensitivity_pct"] == 80.0
        assert calc_data["metrics"]["specificity_pct"] == 90.0

        bp = check_blueprint(BlueprintRequest(
            total_questions=10,
            cognitive_pct={"Recall": 20, "Understanding": 20, "Application": 20, "Analysis": 20, "Data interpretation": 20},
            difficulty_pct={"Easy": 20, "Moderate": 60, "Hard": 20},
            competency_weights={scr_comp["official_code"]: 10},
        ))
        assert bp["valid"] is True

        # 7. Autonomous 5-Stage Iterative Loop (Generator -> Critic -> Reviser -> Validator -> Quality Gate)
        gen_body = run_sync_coro(
            run_generation(
                GenerateRequest(
                    subject_code="COMM",
                    competency_id=scr_comp["id"],
                    cognitive_level="Data interpretation",
                    difficulty="Moderate",
                    question_type="Screening and diagnostic test",
                    n_questions=1,
                    n_options=4,
                    calculation_result=calc_data,
                    provider_override="mock",
                ),
                db=db,
            )
        )
        qid = gen_body["question_ids"][0]
        assert gen_body["iteration_summaries"][0]["iterations_run"] == 2
        assert gen_body["iteration_summaries"][0]["gate_decision"] == "PASS"

        hist = get_question_iterations(qid, db=db)["iterations"]
        assert len(hist) == 2
        assert hist[0]["gate_decision"] == "REVISE"
        assert hist[1]["gate_decision"] == "PASS"
        assert hist[0]["critic_independent"] is False

        # 8. Quality Policy DRAFT -> Edit -> Activate
        pols = get_quality_policies(db=db)["policies"]
        assert pols[0]["status"] == "DRAFT"
        crit_pk = pols[0]["criteria"][0]["id"]
        upd = update_criterion(crit_pk, CriterionUpdate(min_threshold=0.8), admin_user=adm_user, db=db)
        assert upd["min_threshold"] == 0.8
        act = activate_quality_policy(pols[0]["id"], admin_user=adm_user, db=db)
        assert act["status"] == "ACTIVE"

        # 9. Faculty Review Queue, Edit, Approve, Benchmark & Export
        qs = list_questions(db=db)["questions"]
        target = next(q for q in qs if q["id"] == qid)
        assert target["status"] == "PENDING_FACULTY_REVIEW"
        assert target["validation_status"] == "PASSED_AUTOMATED_CHECKS"
        assert "[DEMO-REVISED]" in target["question_stem"]
        assert "80.0" in target["explanation"]

        edit_res = edit_question(
            qid,
            QuestionEditRequest(
                question_stem=target["question_stem"] + " (Faculty verified)",
                options=target["options"],
                correct_option_id=target["correct_option_id"],
                explanation=target["explanation"],
                change_summary="Verified 2x2 denominators",
            ),
            db=db,
        )
        assert edit_res["version"] >= 3

        rev_res = review_question(
            qid,
            ReviewDecisionRequest(decision="FACULTY_APPROVED", comments="Verified against source."),
            db=db,
        )
        assert rev_res["status"] == "FACULTY_APPROVED"

        bm = create_benchmark_dataset(
            CreateDatasetReq(name="CM Gold Set v1", question_ids=[qid], lock_immediately=True),
            admin_user=adm_user,
            db=db,
        )
        assert bm["items_added"] == 1
        bm_run = evaluate_model_on_benchmark(bm["id"], provider="mock", admin_user=adm_user, db=db)
        assert bm_run["metrics"]["evaluated_questions"] >= 1
        assert bm_run["metrics"]["faculty_acceptance_rate_pct"] == 100.0

        assert len(download_export("xlsx", status="FACULTY_APPROVED", db=db).body) > 100
        assert len(download_export("docx", status="FACULTY_APPROVED", db=db).body) > 100
        assert b"FACULTY_APPROVED" in download_export("json", status="FACULTY_APPROVED", db=db).body
    finally:
        db.close()
        engine.dispose()
        for f in (TEST_DB, ROOT / "tests" / "dbg.db"):
            if f.exists():
                f.unlink()
