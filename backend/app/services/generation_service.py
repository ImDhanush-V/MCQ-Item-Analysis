from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.engine.iterative_loop import run_iterative_improvement
from app.engine.prompt_builder import build_mcq_prompts
from app.engine.rules_engine import DEFAULT_RULES, resolve_rule_hierarchy
from app.models import (
    AssessmentRule,
    AuditLog,
    Competency,
    GenerationJob,
    QualityPolicy,
    Question,
    QuestionIteration,
    QuestionOption,
    QuestionSource,
    QuestionVersion,
    Subject,
    SystemConfig,
    ValidationResult,
)
from app.providers.factory import get_llm_provider
from app.services.retrieval_service import retrieve_passages


async def generate_and_persist_mcqs(
    db: Session,
    *,
    subject: Subject,
    competency: Competency,
    cognitive_level: str,
    difficulty: str,
    question_type: str,
    n_questions: int,
    n_options: int,
    document_ids: list[int] | None = None,
    faculty_instructions: str = "",
    calculation_result: dict[str, Any] | None = None,
    user_id: int | None = None,
    provider_override: str | None = None,
) -> dict[str, Any]:
    settings = get_settings()
    provider = get_llm_provider(provider_override, settings)
    prov_status = provider.status()

    query = f"{competency.official_code} {competency.description} {competency.topic} {competency.subtopic} {faculty_instructions}"
    passages = retrieve_passages(
        db,
        subject_id=subject.id,
        query=query,
        competency_code=competency.official_code,
        document_ids=document_ids,
        top_k=5,
    )

    if not passages:
        return {
            "insufficient_evidence": True,
            "reason": "Sufficient evidence was not found in active Central Knowledge Repository documents for this competency. Ask an administrator to index relevant Community Medicine sources.",
            "provider": prov_status.__dict__,
            "questions": [],
        }

    db_rules = db.query(AssessmentRule).filter(AssessmentRule.is_active.is_(True)).all()
    rules = [
        {
            "rule_id": r.rule_id,
            "name": r.name,
            "description": r.description,
            "category": r.category,
            "tier": r.tier,
            "priority": r.priority,
            "mandatory": r.mandatory,
            "validation_method": r.validation_method,
            "applicable_subject": r.applicable_subject,
            "version": r.version,
            "is_active": r.is_active,
        }
        for r in db_rules
    ] or DEFAULT_RULES
    ordered_rules = resolve_rule_hierarchy(rules, subject_code=subject.code)

    # Load active or draft quality policy + iteration configuration
    policy = (
        db.query(QualityPolicy)
        .options(joinedload(QualityPolicy.criteria))
        .filter(QualityPolicy.status == "ACTIVE")
        .first()
    ) or (
        db.query(QualityPolicy)
        .options(joinedload(QualityPolicy.criteria))
        .order_by(QualityPolicy.id.desc())
        .first()
    )
    policy_version = policy.version if policy else "0.1.0-draft"
    policy_status = policy.status if policy else "DRAFT"
    criteria_list = [
        {
            "criterion_id": c.criterion_id,
            "name": c.name,
            "description": c.description,
            "weightage": c.weightage,
            "min_threshold": c.min_threshold,
            "failure_type": c.failure_type,
            "validation_method": c.validation_method,
            "mandatory": c.mandatory,
            "is_active": c.is_active,
        }
        for c in (policy.criteria if policy else [])
    ]

    iter_cfg_row = db.get(SystemConfig, "iteration_settings")
    iter_cfg = iter_cfg_row.value if iter_cfg_row else {}
    max_iterations = int(iter_cfg.get("max_iterations", settings.MAX_REVISION_ITERATIONS))
    critic_provider_override = str(iter_cfg.get("critic_provider", ""))

    sys_prompt, usr_prompt = build_mcq_prompts(
        subject_name=subject.name,
        competency_code=competency.official_code,
        competency_description=competency.description,
        domain=competency.domain,
        nmc_level=competency.nmc_level,
        cognitive_level=cognitive_level,
        difficulty=difficulty,
        question_type=question_type,
        n_questions=n_questions,
        n_options=n_options,
        passages=passages,
        rules=ordered_rules,
        calculation_result=calculation_result,
        faculty_instructions=faculty_instructions,
    )

    raw_output = await provider.generate_json(
        sys_prompt,
        usr_prompt,
        context={
            "passages": passages,
            "competency_code": competency.official_code,
            "competency_description": competency.description,
            "cognitive_level": cognitive_level,
            "difficulty": difficulty,
            "question_type": question_type,
            "n_options": n_options,
            "n_questions": n_questions,
            "calculation_result": calculation_result,
        },
    )

    if raw_output.get("insufficient_evidence"):
        return {
            "insufficient_evidence": True,
            "reason": raw_output.get("reason", "Insufficient source evidence."),
            "provider": prov_status.__dict__,
            "questions": [],
        }

    job = GenerationJob(
        subject_id=subject.id,
        competency_id=competency.id,
        created_by=user_id,
        model_provider=prov_status.provider,
        model_id=prov_status.model_id,
        ruleset_version="1.0.0",
        status="COMPLETED",
        request_payload={
            "competency_code": competency.official_code,
            "cognitive_level": cognitive_level,
            "difficulty": difficulty,
            "question_type": question_type,
            "n_questions": n_questions,
            "n_options": n_options,
        },
    )
    db.add(job)
    db.flush()

    existing_stems = [q[0] for q in db.query(Question.question_stem).filter(Question.subject_id == subject.id).all()]
    saved_questions: list[Question] = []
    iteration_summaries: list[dict[str, Any]] = []

    for item in (raw_output.get("questions") or [])[:n_questions]:
        if not item.get("source_references"):
            item["source_references"] = [
                {
                    "document_id": p["document_id"],
                    "chunk_id": p["chunk_id"],
                    "book_title": p["book_title"],
                    "chapter": p["chapter"],
                    "page_number": p["page_number"],
                    "excerpt": p["content"][:280],
                }
                for p in passages[:2]
            ]

        final_item, val, iterations, gate_decision = await run_iterative_improvement(
            initial_mcq=item,
            generator_provider=provider,
            settings=settings,
            competency_code=competency.official_code,
            competency_description=competency.description,
            topic=competency.topic,
            domain=competency.domain,
            nmc_level=competency.nmc_level,
            mcq_assessable=competency.mcq_assessable,
            cognitive_level=cognitive_level,
            difficulty=difficulty,
            expected_n_options=n_options,
            passages=passages,
            rules=ordered_rules,
            policy_version=policy_version,
            policy_status=policy_status,
            criteria=criteria_list,
            max_iterations=max_iterations,
            critic_provider_override=critic_provider_override,
            calculation_result=calculation_result,
            existing_stems=existing_stems,
        )

        # Always enters human faculty review queue — never auto-approved!
        val_status = (
            "NEEDS_REVISION"
            if gate_decision == "HUMAN_REVIEW_REQUIRED" and val["status"] == "PASSED_AUTOMATED_CHECKS"
            else val["status"]
        )

        q = Question(
            job_id=job.id,
            subject_id=subject.id,
            competency_id=competency.id,
            competency_code=competency.official_code,
            topic=competency.topic,
            question_stem=str(final_item.get("question_stem", "")).strip(),
            correct_option_id=str(final_item.get("correct_option_id", "A")).strip().upper(),
            explanation=str(final_item.get("explanation", "")).strip(),
            option_rationales=final_item.get("option_rationales") or {},
            cognitive_level=cognitive_level,
            difficulty=difficulty,
            question_type=question_type,
            calculation_verification=calculation_result,
            status="PENDING_FACULTY_REVIEW",
            validation_status=val_status,
            ruleset_version="1.0.0",
            model_provider=prov_status.provider,
            model_id=prov_status.model_id,
            is_demo_generated=prov_status.is_demo,
            generated_by=user_id,
        )
        db.add(q)
        db.flush()

        for opt in final_item.get("options") or []:
            db.add(QuestionOption(
                question_id=q.id,
                option_id=str(opt.get("option_id", "")).strip().upper(),
                text=str(opt.get("text", "")).strip(),
            ))

        top_passage_map = {p["chunk_id"]: p for p in passages}
        for ref in final_item.get("source_references") or []:
            cid = ref.get("chunk_id")
            fallback_p = top_passage_map.get(cid) or passages[0]
            db.add(QuestionSource(
                question_id=q.id,
                document_id=int(ref.get("document_id") or fallback_p["document_id"]),
                chunk_id=fallback_p["chunk_id"],
                book_title=str(ref.get("book_title") or fallback_p["book_title"]),
                chapter=str(ref.get("chapter") or fallback_p["chapter"]),
                page_number=int(ref.get("page_number") or fallback_p["page_number"]),
                excerpt=str(ref.get("excerpt") or fallback_p["content"][:280]),
                similarity_score=float(fallback_p.get("score", 0.0)),
            ))

        db.add(ValidationResult(
            question_id=q.id,
            status=val_status,
            checks=val["checks"],
            failed_checks=val["failed_checks"],
            warnings=val["warnings"],
            suggested_corrections=val["suggested_corrections"],
            validator_version=val["validator_version"],
        ))

        for ver_idx, it_rec in enumerate(iterations, start=1):
            db.add(QuestionIteration(question_id=q.id, **it_rec))
            db.add(QuestionVersion(
                question_id=q.id,
                version_number=ver_idx,
                edited_by=user_id,
                change_summary=(
                    f"Iteration {it_rec['iteration_number']} ({it_rec['gate_decision']}) via {it_rec['generator_model']}"
                ),
                snapshot={
                    "question_stem": it_rec["stage_snapshot"].get("question_stem", ""),
                    "options": it_rec["stage_snapshot"].get("options", []),
                    "correct_option_id": it_rec["stage_snapshot"].get("correct_option_id", ""),
                    "explanation": it_rec["stage_snapshot"].get("explanation", ""),
                },
            ))

        db.add(AuditLog(
            user_id=user_id,
            action="QUESTION_GENERATED_ITERATIVE",
            entity_type="question",
            entity_id=str(q.id),
            details={
                "competency": competency.official_code,
                "iterations": len(iterations),
                "gate_decision": gate_decision,
                "policy_status": policy_status,
                "demo": prov_status.is_demo,
            },
        ))

        existing_stems.append(q.question_stem)
        saved_questions.append(q)
        iteration_summaries.append({
            "question_id": q.id,
            "iterations_run": len(iterations),
            "gate_decision": gate_decision,
            "policy_status": policy_status,
        })

    db.commit()
    return {
        "insufficient_evidence": False,
        "provider": prov_status.__dict__,
        "passages_used": passages,
        "question_ids": [q.id for q in saved_questions],
        "iteration_summaries": iteration_summaries,
    }
