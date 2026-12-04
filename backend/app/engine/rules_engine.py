from __future__ import annotations

from typing import Any


TIER_PRIORITY = {
    "global_mandatory": 1,
    "medical_mcq": 2,
    "curriculum": 3,
    "institution": 4,
    "faculty": 5,
    "additional_prompt": 6,
}


DEFAULT_RULES: list[dict[str, Any]] = [
    {
        "rule_id": "MCQ-001",
        "name": "Single Best Answer Structure",
        "description": "Every MCQ must have 4 or 5 options and exactly 1 valid correct option ID.",
        "category": "question_structure",
        "tier": "global_mandatory",
        "priority": 10,
        "mandatory": True,
        "validation_method": "programmatic",
        "applicable_subject": "ALL",
        "question_format": "ALL",
        "parameters": {"minimum_options": 4, "maximum_options": 5, "correct_answers": 1},
        "version": "1.0.0",
    },
    {
        "rule_id": "MCQ-002",
        "name": "Avoid Forbidden Option Clues",
        "description": "Do not use 'All of the above', 'None of the above', or unprompted negative phrasing.",
        "category": "distractor_quality",
        "tier": "medical_mcq",
        "priority": 20,
        "mandatory": True,
        "validation_method": "programmatic",
        "applicable_subject": "ALL",
        "question_format": "ALL",
        "parameters": {"forbidden_phrases": ["all of the above", "none of the above", "both a and b"]},
        "version": "1.0.0",
    },
    {
        "rule_id": "MCQ-003",
        "name": "Source-Grounded Evidence Required",
        "description": "Every generated MCQ must cite retrieved active source passages with authentic page numbers; never fabricate facts or citations.",
        "category": "source_grounding",
        "tier": "global_mandatory",
        "priority": 15,
        "mandatory": True,
        "validation_method": "programmatic",
        "applicable_subject": "ALL",
        "question_format": "ALL",
        "parameters": {"require_source_reference": True},
        "version": "1.0.0",
    },
    {
        "rule_id": "NMC-001",
        "name": "Domain & NMC Level MCQ Assessability",
        "description": "Keep Knowledge/Knows/Knows-How competencies separate from Skills/Communication/Shows-How/Performs competencies; do not represent MCQs as practical skill certification.",
        "category": "curriculum_constraints",
        "tier": "curriculum",
        "priority": 30,
        "mandatory": True,
        "validation_method": "both",
        "applicable_subject": "ALL",
        "question_format": "ALL",
        "parameters": {"non_mcq_levels": ["Shows How", "Performs"], "non_mcq_domains": ["Communication"]},
        "version": "1.0.0",
    },
    {
        "rule_id": "CM-001",
        "name": "Indian Public Health & Programme Guideline Currency",
        "description": "Prefer current active Indian MoHFW / ICMR / NTEP / UIP guidelines over superseded documents; flag conflicting sources for administrator review.",
        "category": "community_medicine_guidelines",
        "tier": "medical_mcq",
        "priority": 24,
        "mandatory": True,
        "validation_method": "both",
        "applicable_subject": "COMM",
        "question_format": "ALL",
        "parameters": {"prefer_active_indian_govt_guidance": True, "exclude_superseded": True},
        "version": "1.0.0",
    },
    {
        "rule_id": "CM-002",
        "name": "Deterministic Epidemiology & Biostatistics Verification",
        "description": "Calculation-based and data-interpretation MCQs must match Python-verified formulas, denominators, units, and time periods.",
        "category": "calculation_correctness",
        "tier": "global_mandatory",
        "priority": 18,
        "mandatory": True,
        "validation_method": "programmatic",
        "applicable_subject": "COMM",
        "question_format": "Calculation-based",
        "parameters": {"require_units_and_denominators": True},
        "version": "1.0.0",
    },
    {
        "rule_id": "INST-001",
        "name": "Explanation & Option Rationale Completeness",
        "description": "Provide a source-grounded rationale for the correct key and each distractor.",
        "category": "institutional_assessment",
        "tier": "institution",
        "priority": 40,
        "mandatory": True,
        "validation_method": "programmatic",
        "applicable_subject": "ALL",
        "question_format": "ALL",
        "parameters": {"require_option_rationales": True},
        "version": "1.0.0",
    },
]


def resolve_rule_hierarchy(rules: list[dict[str, Any]], subject_code: str = "COMM") -> list[dict[str, Any]]:
    """Sort active rules by strict hierarchy so lower-priority instructions cannot override mandatory rules."""
    filtered = [
        r for r in rules
        if r.get("is_active", True) and r.get("applicable_subject", "ALL") in ("ALL", subject_code)
    ]
    return sorted(
        filtered,
        key=lambda r: (TIER_PRIORITY.get(r.get("tier", "faculty"), 99), r.get("priority", 100), r.get("rule_id", "")),
    )
