from __future__ import annotations

import json
from pathlib import Path
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.engine.rules_engine import DEFAULT_RULES
from app.models import (
    AssessmentRule,
    Competency,
    CompetencySource,
    Document,
    DocumentChunk,
    Organization,
    QualityCriterion,
    QualityPolicy,
    RuleVersion,
    Subject,
    SystemConfig,
    Textbook,
    TopicCategory,
    User,
)

OFFICIAL_JSON_PATH = Path(__file__).resolve().parents[1] / "data" / "community_medicine_competencies.json"
TEXTBOOK_INDEX_PATH = Path(__file__).resolve().parents[1] / "data" / "textbook_rag_index.json"


def _load_official_cm_data() -> dict:
    if OFFICIAL_JSON_PATH.exists():
        return json.loads(OFFICIAL_JSON_PATH.read_text(encoding="utf-8"))
    return {"topics": [], "competencies": []}


def seed_initial_data(db: Session) -> None:
    if not db.query(Organization).first():
        org = Organization(name="Medical College Assessment Pilot", code="MCAP-01")
        db.add(org)
        db.flush()
    else:
        org = db.query(Organization).first()

    if not db.query(User).filter(User.email == "faculty@medqgen.local").first():
        db.add(User(
            organization_id=org.id if org else None,
            email="faculty@medqgen.local",
            full_name="Dr. Faculty Reviewer",
            role="faculty",
            password_hash=hash_password("medqgen123"),
        ))
    if not db.query(User).filter(User.email == "admin@medqgen.local").first():
        db.add(User(
            organization_id=org.id if org else None,
            email="admin@medqgen.local",
            full_name="Central Knowledge Administrator",
            role="admin",
            password_hash=hash_password("admin123"),
        ))

    # Community Medicine is the ONLY active pilot subject initially; others are ready for future activation.
    subjects = [
        ("COMM", "Community Medicine", True),
        ("PHARM", "Pharmacology", False),
        ("PATH", "Pathology", False),
        ("ANAT", "Anatomy", False),
        ("PHYS", "Physiology", False),
        ("MICRO", "Microbiology", False),
        ("MED", "Medicine", False),
        ("SURG", "Surgery", False),
    ]
    for code, name, active in subjects:
        existing = db.query(Subject).filter(Subject.code == code).first()
        if not existing:
            db.add(Subject(code=code, name=name, is_active=active))
        else:
            existing.is_active = active
    db.flush()

    cm_data = _load_official_cm_data()
    comm = db.query(Subject).filter(Subject.code == "COMM").first()
    if comm:
        for t in cm_data.get("topics", []):
            if not db.query(TopicCategory).filter(TopicCategory.subject_id == comm.id, TopicCategory.code == t["code"]).first():
                db.add(TopicCategory(subject_id=comm.id, code=t["code"], name=t["label"], display_order=t["number"]))

    if comm and not db.query(CompetencySource).first():
        src = CompetencySource(
            title="Official NMC GMER 2024 Community Medicine Competencies (docs/Community medicine competencies.pdf)",
            curriculum_version="NMC Revised CBME / GMER 2024",
            source_url="docs/Community medicine competencies.pdf",
            is_official=True,
        )
        db.add(src)
        db.flush()

        for c in cm_data.get("competencies", []):
            if not db.query(Competency).filter(Competency.subject_id == comm.id, Competency.official_code == c["code"]).first():
                domain_map = {"K": "Knowledge", "S": "Skills", "A": "Attitude", "C": "Communication"}
                lvl_map = {"K": "Knows", "KH": "Knows How", "SH": "Shows How", "P": "Performs"}
                db.add(Competency(
                    subject_id=comm.id,
                    source_id=src.id,
                    official_code=c["code"],
                    description=c["description"],
                    domain=domain_map.get(c["domain"], c["domain"]),
                    core_status="Core" if c["core"] == "Y" else "Non-Core",
                    topic=c["topic_name"],
                    nmc_level=lvl_map.get(c["level"], c["level"]),
                    mcq_assessable=bool(c["mcq_suitable"]),
                    curriculum_version="NMC Revised CBME / GMER 2024",
                    is_sample=False,
                    verification_status="VERIFIED",
                ))

    for r in DEFAULT_RULES:
        if not db.query(AssessmentRule).filter(AssessmentRule.rule_id == r["rule_id"]).first():
            db.add(AssessmentRule(**r))

    if not db.query(RuleVersion).filter(RuleVersion.version_tag == "1.0.0").first():
        db.add(RuleVersion(version_tag="1.0.0", snapshot=DEFAULT_RULES))

    # Pre-load Central Knowledge Repository textbooks (Sunder Lal 8e indexed + Park 2023 OCR_REQUIRED)
    if comm and TEXTBOOK_INDEX_PATH.exists() and not db.query(Document).first():
        tb_payload = json.loads(TEXTBOOK_INDEX_PATH.read_text(encoding="utf-8"))
        for book in tb_payload.get("books", []):
            tb = Textbook(
                subject_id=comm.id,
                title=book["book_title"],
                author=book.get("authors", ""),
                issuing_authority="Standard Indian MBBS Reference Textbook",
                edition="2023",
                publication_year=2023,
            )
            db.add(tb)
            db.flush()
            doc = Document(
                subject_id=comm.id,
                textbook_id=tb.id,
                filename=book["filename"],
                storage_path=f"docs/{book['filename']}",
                file_hash=f"catalog-{book['filename'][:48]}",
                file_type="pdf",
                source_type="textbook",
                topic_category="Community Medicine Core",
                source_status="ACTIVE",
                page_count=book.get("page_count", 0),
                ocr_required=(book.get("status") == "OCR_REQUIRED"),
                status=book.get("status", "INDEXED"),
            )
            db.add(doc)
            db.flush()
            if doc.status == "INDEXED":
                chunk_rows = [
                    {
                        "document_id": doc.id,
                        "subject_id": comm.id,
                        "chunk_index": ch["chunk_index"],
                        "chapter": ch["chapter"],
                        "section": ch["chapter"],
                        "topic": ch["chapter"],
                        "page_number": ch["page_number"],
                        "content": ch["content"],
                        "token_estimate": max(1, len(ch["content"]) // 4),
                        "competency_tags": [],
                        "processing_version": "v1.0",
                    }
                    for ch in tb_payload.get("chunks", [])
                ]
                if chunk_rows:
                    db.bulk_insert_mappings(DocumentChunk, chunk_rows)

    # 15-Criterion Coupled MCQ Quality Policy (from docs/Coupled_MCQ_AI_Quality_Checklist_Community_Medicine.docx)
    if not db.query(QualityPolicy).first():
        policy = QualityPolicy(
            name="Community Medicine Coupled-MCQ Quality Protocol (15 Criteria · 4 Domains)",
            version="1.0.0-checklist",
            status="DRAFT",
            overall_pass_score=27.0,
            notes="Derived from docs/Coupled_MCQ_AI_Quality_Checklist_Community_Medicine.docx: 0 Fails, 9/9 Critical Gates = 2/2, Total >= 27/30, max 4 loops.",
        )
        db.add(policy)
        db.flush()
        criteria = [
            ("S1", "Authenticity & MBBS Relevance", "Realistic public health, field epidemiology, or primary-care scenario at MBBS level.", 1.0, 2.0, "HARD_FAIL", "both", True),
            ("S2", "Focus & Density (No Window Dressing)", "Contains all needed data in 45–110 words without irrelevant narrative fluff.", 1.0, 1.0, "SOFT_FAIL", "both", True),
            ("S3", "Self-Contained Stem Foundation", "All shared facts sit in the stem without peeking at options.", 1.0, 1.0, "SOFT_FAIL", "critic", True),
            ("C1", "Logical Reasoning Pathway Sequencing", "Part i) assessment/diagnosis logically precedes Part ii) intervention/control.", 1.0, 1.0, "SOFT_FAIL", "critic", True),
            ("C2", "Local Independence (No Double Jeopardy)", "Part ii) can be answered correctly even if Part i) was missed.", 1.0, 2.0, "HARD_FAIL", "both", True),
            ("C3", "No Forward-Feeding / Cueing", "Part ii) stem and options do not reveal or eliminate Part i) options.", 1.0, 2.0, "HARD_FAIL", "both", True),
            ("L1", "Cover Test / Hand Test (Part 1 & 2)", "Both lead-ins are sharply focused so options can be answered while covered.", 1.0, 2.0, "HARD_FAIL", "both", True),
            ("L2", "Positive Phrasing (No NOT/EXCEPT)", "Both lead-ins use positive phrasing with zero negative exclusions.", 1.0, 2.0, "HARD_FAIL", "deterministic", True),
            ("L3", "Single Construct (No Double-Barreled)", "Each lead-in tests strictly one construct at a time.", 1.0, 1.0, "SOFT_FAIL", "critic", True),
            ("O1", "Option Homogeneity (Part 1 & 2)", "All 4 options in each part belong to the exact same conceptual category.", 1.0, 2.0, "HARD_FAIL", "both", True),
            ("O2", "Distractor Plausibility", "Every distractor reflects realistic borderline MBBS misconceptions.", 1.0, 2.0, "HARD_FAIL", "critic", True),
            ("O3", "Parallel Structure & Length Balance", "Balanced word counts (longest <= 1.5x shortest; Key not longest).", 1.0, 1.0, "SOFT_FAIL", "deterministic", True),
            ("O4", "No Absolutes / Vague Quantifiers", "Zero always/never/exclusively or usually/rarely/often tokens.", 1.0, 2.0, "HARD_FAIL", "deterministic", True),
            ("O5", "No 'All / None of the Above'", "Zero prohibited meta-options across both parts.", 1.0, 2.0, "HARD_FAIL", "deterministic", True),
            ("O6", "No Trigger / Rote Buzzwords", "Clinical/epidemiological observations instead of textbook catchphrases.", 1.0, 1.0, "SOFT_FAIL", "critic", True),
        ]
        for cid, cname, cdesc, wt, thresh, ftype, method, mand in criteria:
            db.add(QualityCriterion(
                policy_id=policy.id,
                criterion_id=cid,
                name=cname,
                description=cdesc,
                weightage=wt,
                min_threshold=thresh,
                failure_type=ftype,
                validation_method=method,
                mandatory=mand,
                version="1.0.0-checklist",
                is_active=True,
            ))

    if not db.get(SystemConfig, "iteration_settings"):
        db.add(SystemConfig(
            key="iteration_settings",
            value={"max_iterations": 4, "critic_provider": "", "critic_model_id": ""},
        ))

    db.commit()
