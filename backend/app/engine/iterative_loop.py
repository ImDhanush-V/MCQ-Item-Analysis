"""Autonomous 5-stage iterative MCQ quality improvement engine.

Stages:
  1. GENERATOR
  2. INDEPENDENT CRITIC (separate prompt + optional separate model; flags same-model use)
  3. REVISER (fixes critic/validator defects without flipping key against source evidence)
  4. DETERMINISTIC VALIDATOR (programmatic checks)
  5. QUALITY GATE (PASS -> Faculty Queue | REVISE -> Next Iteration | HUMAN_REVIEW_REQUIRED)
"""
from __future__ import annotations

import json
from typing import Any

from app.core.config import Settings
from app.providers.base import LLMProvider
from app.providers.factory import get_llm_provider
from app.services.validation_service import validate_mcq


def build_critic_prompt(
    *,
    mcq: dict[str, Any],
    competency_code: str,
    competency_description: str,
    topic: str,
    cognitive_level: str,
    difficulty: str,
    passages: list[dict[str, Any]],
    rules: list[dict[str, Any]],
    criteria: list[dict[str, Any]],
) -> tuple[str, str]:
    system_prompt = "\n".join([
        "You are an independent medical education psychometric critic evaluating a draft Community Medicine MCQ.",
        "Do NOT accept vague praise such as 'looks good'. Challenge medical correctness, answer key accuracy, source support, competency alignment, cognitive level, stem clarity, distractor plausibility, explanation completeness, and assessment rule compliance.",
        "Return strict structured JSON only. Do not output private reasoning traces.",
    ])
    source_block = "\n\n".join(
        f"[SOURCE book=\"{p['book_title']}\" page={p['page_number']}]\n{p['content']}"
        for p in passages
    )
    user_prompt = "\n\n".join([
        f"Draft MCQ (JSON):\n{json.dumps(mcq, indent=2)}",
        f"Target Competency: {competency_code} ({topic}) — {competency_description}\nTarget Cognitive: {cognitive_level} | Target Difficulty: {difficulty}",
        f"Quality Criteria:\n{json.dumps([{'id': c['criterion_id'], 'name': c['name'], 'failure_type': c['failure_type']} for c in criteria], indent=2)}",
        f"Active Rules:\n{json.dumps([{'id': r['rule_id'], 'name': r['name']} for r in rules], indent=2)}",
        f"Supporting Source Passages:\n{source_block}",
        """Return JSON:
{
  "criterion_scores": {"QC-01": 0.9, "QC-02": 0.9, "QC-03": 0.9, "QC-04": 0.85, "QC-05": 0.85, "QC-06": 0.95, "QC-07": 0.8, "QC-08": 0.85, "QC-09": 0.9, "QC-10": 0.9},
  "weaknesses": ["Specific issue 1 if any"],
  "suggested_corrections": ["Actionable fix 1 if any"],
  "source_evidence": ["Exact book/page citation confirming key or defect"],
  "critical_medical_ambiguity": false,
  "requires_revision": false
}""",
    ])
    return system_prompt, user_prompt


def build_reviser_prompt(
    *,
    mcq: dict[str, Any],
    critic: dict[str, Any],
    det_val: dict[str, Any],
    passages: list[dict[str, Any]],
    competency_code: str,
    competency_description: str,
    rules: list[dict[str, Any]],
) -> tuple[str, str]:
    system_prompt = "\n".join([
        "You are a Community Medicine MCQ revising specialist.",
        "Address every weakness raised by the independent critic and deterministic validator using ONLY retrieved source passages.",
        "CRITICAL SAFETY RULE: Never alter correct_option_id merely to satisfy a critic unless retrieved source passages explicitly contradict the original key.",
        "Return strict valid JSON matching the exact MCQ object schema.",
    ])
    source_block = "\n\n".join(
        f"[SOURCE document_id={p['document_id']} chunk_id={p['chunk_id']} book=\"{p['book_title']}\" page={p['page_number']}]\n{p['content']}"
        for p in passages
    )
    user_prompt = "\n\n".join([
        f"Original MCQ:\n{json.dumps(mcq, indent=2)}",
        f"Critic Findings:\n{json.dumps(critic, indent=2)}",
        f"Deterministic Checks:\n{json.dumps(det_val, indent=2)}",
        f"Competency: {competency_code} — {competency_description}",
        f"Mandatory Rules:\n{json.dumps([r['rule_id'] + ': ' + r['description'] for r in rules if r.get('mandatory')], indent=2)}",
        f"Retrieved Passages:\n{source_block}",
        "Return the revised single MCQ JSON object (keys: question_stem, options, correct_option_id, explanation, option_rationales, source_references).",
    ])
    return system_prompt, user_prompt


async def _run_critic(
    critic_provider: LLMProvider,
    *,
    mcq: dict[str, Any],
    competency_code: str,
    competency_description: str,
    topic: str,
    cognitive_level: str,
    difficulty: str,
    passages: list[dict[str, Any]],
    rules: list[dict[str, Any]],
    criteria: list[dict[str, Any]],
    iteration_no: int,
) -> dict[str, Any]:
    if critic_provider.status().is_demo:
        # Deterministic DEMO MODE critic: finds a realistic distractor/explanation weakness on iteration 1
        # so the reviser stage demonstrates real autonomous improvement on iteration 2.
        weaknesses: list[str] = []
        suggestions: list[str] = []
        scores = {c["criterion_id"]: 2.0 for c in criteria}

        if iteration_no == 1 and "[DEMO-REVISED]" not in str(mcq.get("question_stem", "")):
            weaknesses.append("Distractor rationale and clinical framing can be sharpened to align strictly with Community Medicine context.")
            suggestions.append("Refine stem specificity, verify denominator/time-frame clarity, and strengthen distractor rationales.")
            scores["S2"] = 1.0
            scores["O3"] = 1.0
            requires_rev = True
        else:
            requires_rev = False

        top = passages[0]
        return {
            "criterion_scores": scores,
            "weaknesses": weaknesses,
            "suggested_corrections": suggestions,
            "source_evidence": [f"{top.get('book_title', 'Central Source')} (p. {top.get('page_number', 1)})"],
            "critical_medical_ambiguity": False,
            "requires_revision": requires_rev,
        }

    sys_p, usr_p = build_critic_prompt(
        mcq=mcq,
        competency_code=competency_code,
        competency_description=competency_description,
        topic=topic,
        cognitive_level=cognitive_level,
        difficulty=difficulty,
        passages=passages,
        rules=rules,
        criteria=criteria,
    )
    res = await critic_provider.generate_json(sys_p, usr_p, context={"passages": passages})
    if not isinstance(res.get("criterion_scores"), dict):
        res["criterion_scores"] = {}
    return res


async def _run_reviser(
    reviser_provider: LLMProvider,
    *,
    mcq: dict[str, Any],
    critic: dict[str, Any],
    det_val: dict[str, Any],
    passages: list[dict[str, Any]],
    competency_code: str,
    competency_description: str,
    rules: list[dict[str, Any]],
) -> dict[str, Any]:
    if reviser_provider.status().is_demo:
        revised = dict(mcq)
        stem = str(revised.get("question_stem", ""))
        if "[DEMO-REVISED]" not in stem:
            revised["question_stem"] = stem.replace("[DEMO MODE]", "[DEMO MODE][DEMO-REVISED]", 1)
        rationales = dict(revised.get("option_rationales") or {})
        for k, v in rationales.items():
            if k != revised.get("correct_option_id"):
                rationales[k] = f"{v} (Clarified distinction vs source evidence.)"
        revised["option_rationales"] = rationales
        return revised

    sys_p, usr_p = build_reviser_prompt(
        mcq=mcq,
        critic=critic,
        det_val=det_val,
        passages=passages,
        competency_code=competency_code,
        competency_description=competency_description,
        rules=rules,
    )
    res = await reviser_provider.generate_json(sys_p, usr_p, context={"passages": passages})
    return res if "question_stem" in res else mcq


def evaluate_quality_gate(
    *,
    det_val: dict[str, Any],
    critic: dict[str, Any],
    criteria: list[dict[str, Any]],
    policy_status: str,
    passages: list[dict[str, Any]],
    iteration_no: int,
    max_iterations: int,
) -> tuple[str, list[str]]:
    """Return (PASS | REVISE | HUMAN_REVIEW_REQUIRED, reasons)."""
    reasons: list[str] = []

    if det_val["status"] == "INSUFFICIENT_SOURCE_EVIDENCE":
        return "HUMAN_REVIEW_REQUIRED", ["Insufficient source evidence retrieved."]

    if any(p.get("source_status") == "CONFLICT_FLAGGED" for p in passages):
        reasons.append("Retrieved passage comes from a CONFLICT_FLAGGED guideline source.")
        return "HUMAN_REVIEW_REQUIRED", reasons

    if critic.get("critical_medical_ambiguity"):
        reasons.append("Critic flagged critical medical ambiguity requiring faculty/specialist review.")
        return "HUMAN_REVIEW_REQUIRED", reasons

    scores: dict[str, float] = critic.get("criterion_scores") or {}
    hard_failed = False
    soft_failed = False

    if det_val["failed_checks"]:
        hard_failed = True
        reasons.extend(det_val["failed_checks"])

    for c in criteria:
        if not c.get("is_active", True):
            continue
        cid = c["criterion_id"]
        thresh = c.get("min_threshold")
        val = scores.get(cid)
        if thresh is not None and val is not None and float(val) < float(thresh):
            msg = f"{cid} ({c['name']}) scored {val} below threshold {thresh}"
            reasons.append(msg)
            if c.get("failure_type") == "HARD_FAIL":
                hard_failed = True
            else:
                soft_failed = True

    if critic.get("requires_revision") or critic.get("weaknesses"):
        soft_failed = True
        reasons.extend(critic.get("weaknesses") or [])

    if not hard_failed and not soft_failed:
        return "PASS", ([f"Experimental validation passed under {policy_status} policy."] if policy_status == "DRAFT" else ["Passed active quality policy benchmark."])

    if iteration_no >= max_iterations:
        reasons.append(f"Reached maximum configured revision iterations ({max_iterations}).")
        return "HUMAN_REVIEW_REQUIRED", reasons

    return "REVISE", reasons


async def run_iterative_improvement(
    *,
    initial_mcq: dict[str, Any],
    generator_provider: LLMProvider,
    settings: Settings,
    competency_code: str,
    competency_description: str,
    topic: str,
    domain: str,
    nmc_level: str,
    mcq_assessable: bool,
    cognitive_level: str,
    difficulty: str,
    expected_n_options: int,
    passages: list[dict[str, Any]],
    rules: list[dict[str, Any]],
    policy_version: str,
    policy_status: str,
    criteria: list[dict[str, Any]],
    max_iterations: int,
    critic_provider_override: str = "",
    calculation_result: dict[str, Any] | None = None,
    existing_stems: list[str] | None = None,
) -> tuple[dict[str, Any], dict[str, Any], list[dict[str, Any]], str]:
    """Run bounded Critic -> Reviser -> Deterministic Validator -> Quality Gate loop."""
    gen_st = generator_provider.status()
    critic_prov_name = (critic_provider_override or settings.CRITIC_MODEL_PROVIDER or "").strip()
    critic_provider = get_llm_provider(critic_prov_name or gen_st.provider, settings)
    crit_st = critic_provider.status()

    # Honest independence check: true independence requires distinct provider or distinct model ID
    critic_independent = (
        crit_st.provider != gen_st.provider or crit_st.model_id != gen_st.model_id
    ) and not gen_st.is_demo

    current_mcq = dict(initial_mcq)
    iterations: list[dict[str, Any]] = []
    final_decision = "HUMAN_REVIEW_REQUIRED"
    final_det_val: dict[str, Any] = {}

    for it_num in range(1, max(1, max_iterations) + 1):
        critic_out = await _run_critic(
            critic_provider,
            mcq=current_mcq,
            competency_code=competency_code,
            competency_description=competency_description,
            topic=topic,
            cognitive_level=cognitive_level,
            difficulty=difficulty,
            passages=passages,
            rules=rules,
            criteria=criteria,
            iteration_no=it_num,
        )

        det_val = validate_mcq(
            current_mcq,
            expected_n_options=expected_n_options,
            domain=domain,
            nmc_level=nmc_level,
            mcq_assessable=mcq_assessable,
            passages=passages,
            calculation_result=calculation_result,
            existing_stems=existing_stems,
        )

        gate_decision, gate_reasons = evaluate_quality_gate(
            det_val=det_val,
            critic=critic_out,
            criteria=criteria,
            policy_status=policy_status,
            passages=passages,
            iteration_no=it_num,
            max_iterations=max_iterations,
        )

        iterations.append({
            "iteration_number": it_num,
            "stage_snapshot": dict(current_mcq),
            "critic_findings": critic_out,
            "weaknesses": critic_out.get("weaknesses") or gate_reasons,
            "revision_instructions": critic_out.get("suggested_corrections") or [],
            "deterministic_checks": det_val,
            "criterion_scores": critic_out.get("criterion_scores") or {},
            "gate_decision": gate_decision,
            "generator_model": f"{gen_st.provider}:{gen_st.model_id}",
            "critic_model": f"{crit_st.provider}:{crit_st.model_id}",
            "critic_independent": critic_independent,
            "policy_version": policy_version,
            "policy_status": policy_status,
        })

        final_det_val = det_val
        final_decision = gate_decision

        if gate_decision in ("PASS", "HUMAN_REVIEW_REQUIRED"):
            break

        # Revise before next iteration
        current_mcq = await _run_reviser(
            generator_provider,
            mcq=current_mcq,
            critic=critic_out,
            det_val=det_val,
            passages=passages,
            competency_code=competency_code,
            competency_description=competency_description,
            rules=rules,
        )

    return current_mcq, final_det_val, iterations, final_decision
