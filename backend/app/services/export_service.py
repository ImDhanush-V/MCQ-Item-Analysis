from __future__ import annotations

import io
import json
from typing import Any

from docx import Document as DocxDocument
from openpyxl import Workbook


def serialize_question(q: Any) -> dict[str, Any]:
    return {
        "id": q.id,
        "competency_code": q.competency_code,
        "topic": q.topic,
        "question_stem": q.question_stem,
        "options": [{"option_id": o.option_id, "text": o.text} for o in sorted(q.options, key=lambda x: x.option_id)],
        "correct_option_id": q.correct_option_id,
        "explanation": q.explanation,
        "option_rationales": q.option_rationales,
        "cognitive_level": q.cognitive_level,
        "difficulty": q.difficulty,
        "question_type": q.question_type,
        "status": q.status,
        "validation_status": q.validation_status,
        "ruleset_version": q.ruleset_version,
        "model_provider": q.model_provider,
        "model_id": q.model_id,
        "is_demo_generated": q.is_demo_generated,
        "sources": [
            {
                "book_title": s.book_title,
                "chapter": s.chapter,
                "page_number": s.page_number,
                "excerpt": s.excerpt,
                "similarity_score": s.similarity_score,
            }
            for s in q.sources
        ],
        "validations": [
            {
                "status": v.status,
                "checks": v.checks,
                "failed_checks": v.failed_checks,
                "warnings": v.warnings,
                "suggested_corrections": v.suggested_corrections,
                "validator_version": v.validator_version,
            }
            for v in q.validations
        ],
        "versions": [
            {
                "version_number": ver.version_number,
                "change_summary": ver.change_summary,
                "created_at": ver.created_at.isoformat() if ver.created_at else None,
            }
            for ver in sorted(q.versions, key=lambda x: x.version_number)
        ],
    }


def export_excel(questions: list[dict[str, Any]]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "MedQGen_Questions"
    ws.append([
        "ID", "Competency", "Topic", "Cognitive Level", "Difficulty", "Status",
        "Stem", "Option A", "Option B", "Option C", "Option D", "Option E",
        "Correct Key", "Explanation", "Source Citation", "Model",
    ])
    for q in questions:
        opts = {o["option_id"]: o["text"] for o in q["options"]}
        cite = "; ".join(f"{s['book_title']} (Ch: {s['chapter']}, p.{s['page_number']})" for s in q["sources"])
        ws.append([
            q["id"], q["competency_code"], q["topic"], q["cognitive_level"], q["difficulty"], q["status"],
            q["question_stem"], opts.get("A", ""), opts.get("B", ""), opts.get("C", ""), opts.get("D", ""), opts.get("E", ""),
            q["correct_option_id"], q["explanation"], cite, f"{q['model_provider']}:{q['model_id']}",
        ])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def export_docx(questions: list[dict[str, Any]]) -> bytes:
    doc = DocxDocument()
    doc.add_heading("MedQGen AI — Community Medicine Question Export", level=1)
    for idx, q in enumerate(questions, start=1):
        doc.add_heading(f"Q{idx}. [{q['competency_code']} | {q['cognitive_level']} | {q['difficulty']}]", level=2)
        if q["is_demo_generated"]:
            doc.add_paragraph("[Generated in DEMO MODE — requires faculty verification]")
        doc.add_paragraph(q["question_stem"])
        for opt in q["options"]:
            doc.add_paragraph(f"{opt['option_id']}. {opt['text']}")
        doc.add_paragraph(f"Correct Answer: {q['correct_option_id']}")
        doc.add_paragraph(f"Explanation: {q['explanation']}")
        if q["sources"]:
            cite = "; ".join(f"{s['book_title']} (p. {s['page_number']})" for s in q["sources"])
            doc.add_paragraph(f"Source Reference: {cite}")
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def export_json(questions: list[dict[str, Any]]) -> bytes:
    return json.dumps({"questions": questions}, indent=2).encode("utf-8")
