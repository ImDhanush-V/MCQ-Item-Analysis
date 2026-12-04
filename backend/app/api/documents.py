from __future__ import annotations

from pathlib import Path
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.cache import api_cache
from app.core.config import get_settings
from app.core.security import require_role
from app.database.session import get_db
from app.models import AuditLog, Document, DocumentChunk, Subject, Textbook, User
from app.services.document_processor import chunk_pages, extract_pages, sha256_bytes
from app.services.retrieval_service import retrieve_passages

router = APIRouter(prefix="/documents", tags=["documents"])

ALLOWED_EXTS = {".pdf", ".docx", ".txt", ".md"}


@router.get("")
def list_documents(subject_code: str = "COMM", db: Session = Depends(get_db)):
    cache_key = f"documents:{subject_code}"
    cached = api_cache.get(cache_key)
    if cached is not None:
        return cached

    subj = db.query(Subject).filter(Subject.code == subject_code).first()
    q = db.query(Document)
    if subj:
        q = q.filter(Document.subject_id == subj.id)
    docs = q.order_by(Document.created_at.desc()).all()

    doc_ids = [d.id for d in docs]
    tb_ids = list({d.textbook_id for d in docs if d.textbook_id})

    textbook_map = (
        {t.id: t for t in db.query(Textbook).filter(Textbook.id.in_(tb_ids)).all()}
        if tb_ids
        else {}
    )
    chunk_count_map = (
        dict(
            db.query(DocumentChunk.document_id, func.count(DocumentChunk.id))
            .filter(DocumentChunk.document_id.in_(doc_ids))
            .group_by(DocumentChunk.document_id)
            .all()
        )
        if doc_ids
        else {}
    )

    out = []
    for d in docs:
        tb = textbook_map.get(d.textbook_id) if d.textbook_id else None
        out.append({
            "id": d.id,
            "filename": d.filename,
            "file_type": d.file_type,
            "source_type": d.source_type,
            "topic_category": d.topic_category,
            "source_status": d.source_status,
            "supersedes_document_id": d.supersedes_document_id,
            "conflict_note": d.conflict_note,
            "book_title": tb.title if tb else d.filename,
            "author": tb.author if tb else "",
            "issuing_authority": tb.issuing_authority if tb else "",
            "edition": tb.edition if tb else "",
            "publication_date": tb.publication_date if tb else "",
            "effective_date": tb.effective_date if tb else "",
            "last_reviewed_date": tb.last_reviewed_date if tb else "",
            "license_permission": tb.license_permission if tb else "",
            "page_count": d.page_count,
            "ocr_required": d.ocr_required,
            "status": d.status,
            "chunk_count": int(chunk_count_map.get(d.id, 0)),
            "processing_report": d.processing_report,
            "created_at": d.created_at.isoformat() if d.created_at else None,
        })
    return api_cache.set(cache_key, {"documents": out}, ttl_seconds=30.0)


@router.post("/upload")
async def upload_central_document(
    file: UploadFile = File(...),
    subject_code: str = Form("COMM"),
    source_type: str = Form("textbook"),
    book_title: str = Form(""),
    author: str = Form(""),
    issuing_authority: str = Form(""),
    edition: str = Form(""),
    publication_date: str = Form(""),
    effective_date: str = Form(""),
    last_reviewed_date: str = Form(""),
    license_permission: str = Form("Institutional Educational Use"),
    topic: str = Form("Epidemiology"),
    supersedes_document_id: int | None = Form(None),
    admin_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    """Administrator-only Central Knowledge Repository ingestion with provenance & supersession."""
    settings = get_settings()
    subj = db.query(Subject).filter(Subject.code == subject_code).first()
    if not subj:
        raise HTTPException(status_code=404, detail=f"Subject {subject_code} not found")

    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_EXTS:
        raise HTTPException(status_code=400, detail=f"Unsupported file type {ext}. Allowed: {', '.join(sorted(ALLOWED_EXTS))}")

    data = await file.read()
    if len(data) > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"File exceeds {settings.MAX_UPLOAD_MB} MB limit.")

    fhash = sha256_bytes(data)
    dup = db.query(Document).filter(Document.file_hash == fhash).first()
    if dup:
        raise HTTPException(status_code=409, detail=f"Duplicate document already in repository as '{dup.filename}' (id={dup.id}).")

    upload_dir = Path(settings.UPLOAD_DIR)
    upload_dir.mkdir(parents=True, exist_ok=True)
    save_path = upload_dir / f"{fhash[:12]}_{Path(file.filename or 'upload').name}"
    save_path.write_bytes(data)

    tb = Textbook(
        subject_id=subj.id,
        title=book_title.strip() or Path(file.filename or "Uploaded Reference").stem,
        author=author.strip(),
        issuing_authority=issuing_authority.strip(),
        edition=edition.strip(),
        publication_date=publication_date.strip(),
        effective_date=effective_date.strip(),
        last_reviewed_date=last_reviewed_date.strip(),
        license_permission=license_permission.strip(),
    )
    db.add(tb)
    db.flush()

    doc = Document(
        subject_id=subj.id,
        textbook_id=tb.id,
        uploaded_by=admin_user.id,
        filename=file.filename or save_path.name,
        storage_path=str(save_path),
        file_hash=fhash,
        file_type=ext.lstrip("."),
        source_type=source_type,
        topic_category=topic,
        source_status="ACTIVE",
        supersedes_document_id=supersedes_document_id,
        status="PROCESSING",
    )
    db.add(doc)
    db.flush()

    if supersedes_document_id:
        old = db.get(Document, supersedes_document_id)
        if old:
            old.source_status = "SUPERSEDED"

    try:
        pages, ocr_required, report = extract_pages(save_path, ext)
        doc.page_count = len(pages)
        doc.ocr_required = ocr_required
        doc.processing_report = report
        doc.status = "OCR_REQUIRED" if ocr_required and report["selectable_characters"] < 100 else "EXTRACTED"

        chunks = chunk_pages(pages, topic=topic)
        if chunks:
            doc.status = "CHUNKED"
            for ch in chunks:
                db.add(DocumentChunk(document_id=doc.id, subject_id=subj.id, **ch))
            doc.status = "INDEXED"
        db.add(AuditLog(user_id=admin_user.id, action="CENTRAL_DOCUMENT_INDEXED", entity_type="document", entity_id=str(doc.id), details={"chunks": len(chunks), "source_type": source_type}))
        db.commit()
    except Exception as exc:
        doc.status = "FAILED"
        doc.processing_report = {"error": str(exc)}
        db.commit()
        raise HTTPException(status_code=500, detail=f"Document processing failed: {exc}") from exc

    return {"id": doc.id, "filename": doc.filename, "status": doc.status, "source_status": doc.source_status, "chunks_indexed": len(chunks)}


class ConflictRequest(BaseModel):
    conflict_note: str


@router.post("/{doc_id}/flag-conflict")
def flag_source_conflict(
    doc_id: int,
    req: ConflictRequest,
    admin_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    doc = db.get(Document, doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    doc.source_status = "CONFLICT_FLAGGED"
    doc.conflict_note = req.conflict_note.strip()
    db.add(AuditLog(user_id=admin_user.id, action="SOURCE_CONFLICT_FLAGGED", entity_type="document", entity_id=str(doc.id)))
    db.commit()
    return {"id": doc.id, "source_status": doc.source_status, "conflict_note": doc.conflict_note}


@router.post("/{doc_id}/supersede")
def mark_superseded(
    doc_id: int,
    admin_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    doc = db.get(Document, doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    doc.source_status = "SUPERSEDED"
    db.add(AuditLog(user_id=admin_user.id, action="SOURCE_SUPERSEDED", entity_type="document", entity_id=str(doc.id)))
    db.commit()
    return {"id": doc.id, "source_status": doc.source_status}


@router.post("/load-sample")
def load_sample_community_medicine(db: Session = Depends(get_db)):
    """Load an educational sample Community Medicine Central Knowledge note for testing."""
    subj = db.query(Subject).filter(Subject.code == "COMM").first()
    if not subj:
        raise HTTPException(status_code=404, detail="Community Medicine subject missing")

    sample_text = (
        "Chapter 1: Epidemiological Study Designs — Cohort & Case-Control Measures\n\n"
        "In a cohort study, incidence among the exposed divided by incidence among the unexposed yields Relative Risk (RR), "
        "and Attributable Risk percent quantifies the proportion of disease among the exposed preventable if the exposure is removed. "
        "In a case-control study, because population-at-risk incidence cannot be directly computed, Odds Ratio (OR = ad/bc) estimates strength of association.\n\n"
        "Chapter 2: Screening and Diagnostic Tests — 2x2 Validity & Predictive Values\n\n"
        "Sensitivity = TP / (TP + FN) measures the ability of a screening test to correctly identify true diseased individuals, "
        "whereas Specificity = TN / (FP + TN) measures correct identification of non-diseased individuals. Positive Predictive Value (PPV = TP / (TP + FP)) "
        "varies directly with disease prevalence in the screened population.\n\n"
        "Chapter 3: Biostatistics & Demography Indicators\n\n"
        "Standard Error of the mean equals SD / sqrt(n), and the 95% confidence interval is Mean +/- 1.96 * SE. "
        "Infant Mortality Rate (IMR) is expressed per 1,000 live births in a calendar year, while Maternal Mortality Ratio (MMR) is expressed per 100,000 live births.\n\n"
        "Chapter 4: National Health Programmes (Indian MoHFW Guidelines)\n\n"
        "Under the National Tuberculosis Elimination Programme (NTEP), CBNAAT/Truenat molecular diagnostics and daily weight-band FDC regimens "
        "form the core strategy for presumptive TB diagnosis and universal drug-susceptibility testing. Under the Universal Immunization Programme (UIP), "
        "BCG, Hepatitis B birth dose, OPV-0, Pentavalent, Rotavirus, fIPV, PCV, and MR vaccines follow the national cold-chain schedule."
    )
    fhash = sha256_bytes(sample_text.encode("utf-8"))
    existing = db.query(Document).filter(Document.file_hash == fhash).first()
    if existing:
        return {"id": existing.id, "filename": existing.filename, "status": existing.status, "already_loaded": True}

    settings = get_settings()
    upload_dir = Path(settings.UPLOAD_DIR)
    upload_dir.mkdir(parents=True, exist_ok=True)
    save_path = upload_dir / "sample_community_medicine_core.txt"
    save_path.write_text(sample_text, encoding="utf-8")

    tb = Textbook(
        subject_id=subj.id,
        title="[SAMPLE] Community Medicine Central Knowledge Notes",
        author="MedQGen Educational Pilot",
        issuing_authority="Pilot Reference (Upload official Park / MoHFW guidelines in Admin)",
        edition="Pilot 2024",
        effective_date="2024-09-12",
        last_reviewed_date="2026-12-02",
        license_permission="Internal Sample Educational Text",
    )
    db.add(tb)
    db.flush()

    doc = Document(
        subject_id=subj.id,
        textbook_id=tb.id,
        filename="sample_community_medicine_core.txt",
        storage_path=str(save_path),
        file_hash=fhash,
        file_type="txt",
        source_type="faculty_notes",
        topic_category="Epidemiology",
        source_status="ACTIVE",
        page_count=4,
        status="INDEXED",
        processing_report={"page_count": 4, "ocr_required": False, "selectable_characters": len(sample_text)},
    )
    db.add(doc)
    db.flush()

    pages = [(idx + 1, part) for idx, part in enumerate(sample_text.split("\n\nChapter "))]
    chunks = chunk_pages(pages, topic="Community Medicine Sample")
    for ch in chunks:
        db.add(DocumentChunk(document_id=doc.id, subject_id=subj.id, **ch))
    db.commit()
    return {"id": doc.id, "filename": doc.filename, "status": doc.status, "chunks_indexed": len(chunks)}


@router.get("/{doc_id}/chunks")
def list_chunks(doc_id: int, db: Session = Depends(get_db)):
    doc = db.get(Document, doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    chunks = db.query(DocumentChunk).filter(DocumentChunk.document_id == doc_id).order_by(DocumentChunk.chunk_index).all()
    return {
        "document": {"id": doc.id, "filename": doc.filename, "status": doc.status, "source_status": doc.source_status},
        "chunks": [
            {
                "id": c.id,
                "chunk_index": c.chunk_index,
                "chapter": c.chapter,
                "page_number": c.page_number,
                "content": c.content,
            }
            for c in chunks
        ],
    }


class SearchRequest(BaseModel):
    query: str
    subject_code: str = "COMM"
    competency_code: str = ""
    topic_filter: str = ""
    top_k: int = 5


@router.post("/search")
def search_chunks(req: SearchRequest, db: Session = Depends(get_db)):
    subj = db.query(Subject).filter(Subject.code == req.subject_code).first()
    if not subj:
        raise HTTPException(status_code=404, detail="Subject not found")
    hits = retrieve_passages(
        db,
        subject_id=subj.id,
        query=req.query,
        competency_code=req.competency_code,
        topic_filter=req.topic_filter,
        top_k=req.top_k,
    )
    return {"results": hits}
