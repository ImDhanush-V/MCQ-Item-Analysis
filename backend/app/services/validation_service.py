from __future__ import annotations

from typing import Any


FORBIDDEN_PHRASES = ("all of the above", "none of the above", "both a and b")


def validate_mcq(
    mcq: dict[str, Any],
    *,
    expected_n_options: int,
    domain: str = "Knowledge",
    nmc_level: str = "Knows",
    mcq_assessable: bool = True,
    passages: list[dict[str, Any]] | None = None,
    calculation_result: dict[str, Any] | None = None,
    existing_stems: list[str] | None = None,
) -> dict[str, Any]:
    """Independent deterministic quality & accuracy checks for Community Medicine MCQs."""
    checks: list[dict[str, Any]] = []
    failed: list[str] = []
    warnings: list[str] = []
    suggestions: list[str] = []

    stem = str(mcq.get("question_stem", "")).strip()
    options = mcq.get("options") or []
    correct_id = str(mcq.get("correct_option_id", "")).strip().upper()
    explanation = str(mcq.get("explanation", "")).strip()
    rationales = mcq.get("option_rationales") or {}
    sources = mcq.get("source_references") or []

    # 1. Structural check
    option_ids = [str(o.get("option_id", "")).strip().upper() for o in options]
    opt_texts = [str(o.get("text", "")).strip() for o in options]
    struct_ok = (
        len(stem) >= 20
        and 4 <= len(options) <= 5
        and len(options) == expected_n_options
        and all(opt_texts)
        and len(set(option_ids)) == len(option_ids)
        and correct_id in option_ids
    )
    checks.append({"code": "MCQ-001", "name": "Question Construction Compliance", "passed": struct_ok})
    if not struct_ok:
        failed.append("Invalid stem length, option count, or correct_option_id.")
        suggestions.append(f"Ensure stem >= 20 chars and {expected_n_options} distinct non-empty options exist.")

    # 2. Forbidden option clues / Distractor quality
    joined_opts = " ".join(opt_texts).lower()
    clue_hits = [p for p in FORBIDDEN_PHRASES if p in joined_opts]
    clues_ok = len(clue_hits) == 0
    checks.append({"code": "MCQ-002", "name": "Distractor Quality (No Clues)", "passed": clues_ok})
    if not clues_ok:
        failed.append(f"Forbidden option phrasing found: {', '.join(clue_hits)}")

    # 3. Source support
    source_ok = len(sources) > 0 and all(s.get("page_number") for s in sources)
    checks.append({"code": "MCQ-003", "name": "Source Support & Page Citation", "passed": source_ok})
    if not source_ok:
        failed.append("Missing retrieved central knowledge source passage or page number.")

    # 4. Programme guideline currency / conflict check
    flagged_conflicts = [p for p in (passages or []) if p.get("source_status") == "CONFLICT_FLAGGED"]
    superseded_refs = [p for p in (passages or []) if p.get("source_status") == "SUPERSEDED"]
    guide_ok = len(flagged_conflicts) == 0 and len(superseded_refs) == 0
    checks.append({"code": "GUIDE-001", "name": "Current vs Outdated Guideline Check", "passed": guide_ok})
    if flagged_conflicts:
        warnings.append(f"Retrieved passage comes from a CONFLICT_FLAGGED source ({flagged_conflicts[0].get('book_title')}); verify against active MoHFW guideline.")
    if superseded_refs:
        failed.append("Superseded guideline referenced.")

    # 5. Deterministic Calculation & Numerical Consistency
    calc_ok = True
    if calculation_result and calculation_result.get("metrics"):
        opt_map = {str(o.get("option_id", "")).upper(): str(o.get("text", "")) for o in options}
        correct_text = opt_map.get(correct_id, "")
        expected_vals = [str(v) for v in calculation_result["metrics"].values()]
        calc_ok = any(v in correct_text or v in explanation for v in expected_vals)
        if not calc_ok:
            failed.append(f"Calculation mismatch: correct answer/explanation does not contain Python-verified value(s) {expected_vals}.")
            suggestions.append(f"Verify numerical answer matches deterministic working: {calculation_result.get('working', '')}")
    checks.append({"code": "CALC-001", "name": "Calculation Correctness & Numerical Consistency", "passed": calc_ok})

    # 6. Competency & domain assessability
    nmc_ok = mcq_assessable and nmc_level.strip() not in ("Shows How", "Performs") and domain.strip() != "Communication"
    checks.append({"code": "NMC-001", "name": "Competency & Domain MCQ Assessability", "passed": nmc_ok})
    if not nmc_ok:
        warnings.append(f"Competency domain ({domain}) / NMC level ({nmc_level}) is typically assessed via OSCE/practical rather than standalone MCQ.")

    # 7. Explanation & option rationales
    rationale_ok = len(explanation) >= 20 and all(str(rationales.get(oid, "")).strip() for oid in option_ids)
    checks.append({"code": "INST-001", "name": "Explanation & Option Rationales", "passed": rationale_ok})
    if not rationale_ok:
        warnings.append("Some option rationales or explanation details are brief or missing.")

    # 8. Duplicate detection
    dup_hit = any(stem.lower() == s.strip().lower() for s in (existing_stems or []))
    checks.append({"code": "DUP-001", "name": "Duplicate Question Detection", "passed": not dup_hit})
    if dup_hit:
        failed.append("Exact duplicate stem already exists in question bank.")

    if not source_ok and len(sources) == 0:
        status = "INSUFFICIENT_SOURCE_EVIDENCE"
    elif failed:
        status = "NEEDS_REVISION"
    else:
        status = "PASSED_AUTOMATED_CHECKS"

    return {
        "status": status,
        "checks": checks,
        "failed_checks": failed,
        "warnings": warnings,
        "suggested_corrections": suggestions,
        "validator_version": "community-med-deterministic-v1.1",
    }
