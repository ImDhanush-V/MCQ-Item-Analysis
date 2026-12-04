from __future__ import annotations

import json
from typing import Any


def build_mcq_prompts(
    *,
    subject_name: str,
    competency_code: str,
    competency_description: str,
    domain: str,
    nmc_level: str,
    cognitive_level: str,
    difficulty: str,
    question_type: str,
    n_questions: int,
    n_options: int,
    passages: list[dict[str, Any]],
    rules: list[dict[str, Any]],
    calculation_result: dict[str, Any] | None = None,
    faculty_instructions: str = "",
) -> tuple[str, str]:
    option_ids = ["A", "B", "C", "D", "E"][:n_options]
    mandatory_rules = [r for r in rules if r.get("mandatory")]
    advisory_rules = [r for r in rules if not r.get("mandatory")]

    system_prompt = "\n".join([
        f"You are an expert Indian MBBS {subject_name} faculty educator and psychometrician.",
        "CRITICAL GROUNDING RULE: Use ONLY facts present in the retrieved active source passages and verified calculation outputs below.",
        "If the retrieved passages do not contain enough evidence for the requested competency or Indian programme guideline, return {\"insufficient_evidence\": true, \"reason\": \"...\", \"questions\": []}.",
        "Prefer active Indian government / MoHFW / ICMR guidelines when provided; never mix superseded guidelines or invent statistics, rates, or page numbers.",
        "Distinguish the official NMC learning level (Knows / Knows How / Shows How / Performs) from the configurable cognitive classification (Recall / Understanding / Application / Analysis / Data interpretation).",
        "Mandatory rules (cannot be overridden):",
        *[f"- [{r['rule_id']}] {r['name']}: {r['description']}" for r in mandatory_rules],
        "Return strict valid JSON only.",
    ])

    passage_block = "\n\n".join(
        f"[SOURCE document_id={p['document_id']} chunk_id={p['chunk_id']} status={p.get('source_status', 'ACTIVE')} authority=\"{p.get('issuing_authority', '')}\" effective=\"{p.get('effective_date', '')}\" book=\"{p['book_title']}\" topic=\"{p['topic']}\" page={p['page_number']}]\n{p['content']}"
        for p in passages
    ) or "NO RETRIEVED PASSAGES."

    calc_block = (
        f"Python-Verified Deterministic Calculation Output (use EXACT numbers, units, and denominators — do NOT recalculate differently):\n{json.dumps(calculation_result, indent=2)}"
        if calculation_result
        else "No external calculation block attached."
    )

    user_prompt = "\n\n".join([
        f"Target Competency:\n- Code: {competency_code}\n- Description: {competency_description}\n- Domain: {domain}\n- Official NMC Level: {nmc_level}",
        f"Assessment Blueprint:\n- Subject: {subject_name}\n- Cognitive Classification: {cognitive_level}\n- Target Difficulty: {difficulty}\n- Question Format: {question_type}\n- Count: {n_questions}\n- Options per MCQ: {n_options} ({', '.join(option_ids)})",
        calc_block,
        "Advisory Rules:\n" + ("\n".join(f"- [{r['rule_id']}] {r['description']}" for r in advisory_rules) or "None."),
        f"Additional Faculty Instructions (subordinate to mandatory rules):\n{faculty_instructions.strip() or 'None.'}",
        f"Retrieved Central Knowledge Passages:\n{passage_block}",
        f"""Return JSON matching this exact structure:
{{
  "insufficient_evidence": false,
  "questions": [
    {{
      "question_stem": "...",
      "options": [{', '.join(f'{{"option_id": "{oid}", "text": "..."}}' for oid in option_ids)}],
      "correct_option_id": "{option_ids[0]}",
      "explanation": "Clear explanation citing source page(s) and units/denominators where applicable.",
      "option_rationales": {{ {', '.join(f'"{oid}": "..."' for oid in option_ids)} }},
      "competency_id": "{competency_code}",
      "cognitive_level": "{cognitive_level}",
      "difficulty": "{difficulty}",
      "question_type": "{question_type}",
      "source_references": [
        {{"document_id": 1, "chunk_id": 1, "book_title": "...", "chapter": "...", "page_number": 1, "excerpt": "..."}}
      ]
    }}
  ]
}}""",
    ])
    return system_prompt, user_prompt
