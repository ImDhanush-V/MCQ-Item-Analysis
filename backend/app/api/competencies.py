from __future__ import annotations

import re
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.cache import api_cache
from app.database.session import get_db
from app.models import AuditLog, Competency, CompetencyMapping, CompetencySource, Document, Subject, TopicCategory

router = APIRouter(prefix="/competencies", tags=["competencies"])


@router.get("/topics")
def list_topics(subject_code: str = "COMM", db: Session = Depends(get_db)):
    cache_key = f"topics:{subject_code}"
    cached = api_cache.get(cache_key)
    if cached is not None:
        return cached
    subj = db.query(Subject).filter(Subject.code == subject_code).first()
    if not subj:
        return {"topics": []}
    rows = db.query(TopicCategory).filter(TopicCategory.subject_id == subj.id).order_by(TopicCategory.display_order).all()
    return api_cache.set(
        cache_key,
        {"topics": [{"id": t.id, "code": t.code, "name": t.name, "display_order": t.display_order} for t in rows]},
        ttl_seconds=120.0,
    )


@router.get("")
def list_competencies(
    subject_code: str = "COMM",
    topic: str = "",
    status_filter: str = "",
    mcq_only: bool = False,
    page: int = 1,
    limit: int = 250,
    db: Session = Depends(get_db),
):
    safe_page = max(1, page)
    safe_limit = max(1, min(limit, 500))
    cache_key = f"competencies:{subject_code}:{topic}:{status_filter}:{mcq_only}:{safe_page}:{safe_limit}"
    cached = api_cache.get(cache_key)
    if cached is not None:
        return cached

    subj = db.query(Subject).filter(Subject.code == subject_code).first()
    q = db.query(Competency).filter(Competency.is_active.is_(True))
    if subj:
        q = q.filter(Competency.subject_id == subj.id)
    if topic:
        q = q.filter(Competency.topic == topic)
    if status_filter:
        q = q.filter(Competency.verification_status == status_filter)
    if mcq_only:
        q = q.filter(Competency.mcq_assessable.is_(True))
    total = q.count()
    rows = (
        q.order_by(Competency.official_code)
        .offset((safe_page - 1) * safe_limit)
        .limit(safe_limit)
        .all()
    )
    payload = {
        "total": total,
        "page": safe_page,
        "limit": safe_limit,
        "competencies": [
            {
                "id": c.id,
                "official_code": c.official_code,
                "description": c.description,
                "domain": c.domain,
                "core_status": c.core_status,
                "organ_system": c.organ_system,
                "topic": c.topic,
                "subtopic": c.subtopic,
                "nmc_level": c.nmc_level,
                "mcq_assessable": c.mcq_assessable,
                "curriculum_version": c.curriculum_version,
                "is_sample": c.is_sample,
                "verification_status": c.verification_status,
                "associated_chapters": c.associated_chapters,
            }
            for c in rows
        ],
    }
    return api_cache.set(cache_key, payload, ttl_seconds=120.0)


class CompetencyCreate(BaseModel):
    subject_code: str = "COMM"
    official_code: str
    description: str
    domain: str = "Knowledge"
    core_status: str = "Core"
    organ_system: str = ""
    topic: str = ""
    subtopic: str = ""
    nmc_level: str = "Knows"
    mcq_assessable: bool | None = None
    curriculum_version: str = "NMC Revised CBME 2024"
    is_sample: bool = False


@router.post("")
def create_competency(req: CompetencyCreate, db: Session = Depends(get_db)):
    subj = db.query(Subject).filter(Subject.code == req.subject_code).first()
    if not subj:
        raise HTTPException(status_code=404, detail="Subject not found")
    code = req.official_code.strip().upper()
    if db.query(Competency).filter(Competency.subject_id == subj.id, Competency.official_code == code).first():
        raise HTTPException(status_code=409, detail=f"Competency {code} already exists")
    auto_assessable = (
        req.mcq_assessable
        if req.mcq_assessable is not None
        else (req.domain in ("Knowledge", "Attitude") and req.nmc_level in ("Knows", "Knows How"))
    )
    c = Competency(
        subject_id=subj.id,
        official_code=code,
        description=req.description.strip(),
        domain=req.domain,
        core_status=req.core_status,
        organ_system=req.organ_system.strip(),
        topic=req.topic.strip(),
        subtopic=req.subtopic.strip(),
        nmc_level=req.nmc_level,
        mcq_assessable=auto_assessable,
        curriculum_version=req.curriculum_version,
        is_sample=req.is_sample,
        verification_status="PENDING_VERIFICATION",
    )
    db.add(c)
    db.commit()
    db.refresh(c)
    api_cache.invalidate_prefix("competencies:")
    api_cache.invalidate_prefix("analytics:")
    return {"id": c.id, "official_code": c.official_code, "mcq_assessable": c.mcq_assessable, "verification_status": c.verification_status}


@router.post("/{comp_id}/verify")
def verify_competency(comp_id: int, db: Session = Depends(get_db)):
    c = db.get(Competency, comp_id)
    if not c:
        raise HTTPException(status_code=404, detail="Competency not found")
    c.verification_status = "VERIFIED"
    db.add(AuditLog(action="COMPETENCY_VERIFIED", entity_type="competency", entity_id=str(c.id)))
    db.commit()
    api_cache.invalidate_prefix("competencies:")
    api_cache.invalidate_prefix("analytics:")
    return {"id": c.id, "verification_status": c.verification_status}


class MappingCreate(BaseModel):
    competency_id: int
    document_id: int
    chapter: str = ""
    relevance_note: str = ""


@router.post("/map")
def map_competency_to_document(req: MappingCreate, db: Session = Depends(get_db)):
    if not db.get(Competency, req.competency_id) or not db.get(Document, req.document_id):
        raise HTTPException(status_code=404, detail="Competency or document not found")
    m = CompetencyMapping(
        competency_id=req.competency_id,
        document_id=req.document_id,
        chapter=req.chapter,
        relevance_note=req.relevance_note,
        verified=True,
    )
    db.add(m)
    db.commit()
    return {"id": m.id, "competency_id": m.competency_id, "document_id": m.document_id}


@router.post("/import-nmc")
async def import_nmc_document(file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Extract official CMx.x Community Medicine competency rows from NMC CBME 2024 PDF/text into PENDING_VERIFICATION."""
    import pymupdf

    subj = db.query(Subject).filter(Subject.code == "COMM").first()
    if not subj:
        raise HTTPException(status_code=404, detail="Community Medicine subject missing")

    raw = await file.read()
    if (file.filename or "").lower().endswith(".pdf"):
        doc = pymupdf.open(stream=raw, filetype="pdf")
        text = "\n".join(page.get_text("text") or "" for page in doc)
        doc.close()
    else:
        text = raw.decode("utf-8", errors="ignore")

    src = CompetencySource(
        title=file.filename or "Uploaded NMC CBME 2024 Community Medicine Document",
        curriculum_version="NMC Revised CBME Curriculum 2024",
        source_url="https://www.nmc.org.in/wp-content/uploads/2026/02/12bCompetencyBasedMedicalEducationCBMECurriculum12092024.pdf",
        is_official=True,
    )
    db.add(src)
    db.flush()

    pattern = re.compile(r"\b(CM\d+\.\d+)\s+([^\n]{15,400})")
    imported = 0
    for code, desc in pattern.findall(text):
        code = code.upper()
        if not db.query(Competency).filter(Competency.subject_id == subj.id, Competency.official_code == code).first():
            desc_clean = desc.strip()
            low = desc_clean.lower()
            nmc_level = "Performs" if "perform" in low else "Shows How" if "demonstrate" in low else "Knows How"
            domain = "Communication" if ("counsel" in low or "communicat" in low) else "Skills" if nmc_level in ("Shows How", "Performs") else "Knowledge"
            mcq_ok = domain == "Knowledge" and nmc_level in ("Knows", "Knows How")
            db.add(Competency(
                subject_id=subj.id,
                source_id=src.id,
                official_code=code,
                description=desc_clean,
                domain=domain,
                core_status="Core",
                topic=f"Topic {code.split('.')[0]}",
                nmc_level=nmc_level,
                mcq_assessable=mcq_ok,
                curriculum_version="NMC Revised CBME Curriculum 2024",
                is_sample=False,
                verification_status="PENDING_VERIFICATION",
            ))
            imported += 1
    db.commit()
    return {"imported_count": imported, "verification_status": "PENDING_VERIFICATION"}
