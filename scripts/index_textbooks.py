"""Index Community Medicine textbooks from docs/ into structured JSON chunks + SQLite DB.

- Sunder Lal, Adarsh, Pankaj 8e (2023): selectable text -> extracted page-by-page with TOC chapters & page numbers.
- K. Park (2023): scanned PDF -> accurately recorded as OCR_REQUIRED without fabricating text.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))


def _clean(text: str) -> str:
    text = text.replace("\x00", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def index_sunder_lal(pdf_path: Path) -> dict:
    doc = pymupdf.open(str(pdf_path))
    toc = doc.get_toc()  # list of [level, title, page_1_based]
    # Build ordered chapter markers (level <= 3 headings)
    chapter_markers = [
        (entry[2], entry[1].strip())
        for entry in toc
        if entry[0] in (2, 3) and entry[2] >= 1
    ]
    chapter_markers.sort(key=lambda x: x[0])

    def chapter_for_page(pg: int) -> str:
        cur = "Community Medicine"
        for marker_pg, title in chapter_markers:
            if marker_pg <= pg:
                cur = title
            else:
                break
        return cur

    chunks: list[dict] = []
    chunk_idx = 0
    total_chars = 0

    for idx in range(len(doc)):
        pg_num = idx + 1
        raw = _clean(doc[idx].get_text("text") or "")
        total_chars += len(raw)
        if len(raw) < 120 or pg_num < 32:
            # Skip front-matter cover/TOC pages before page 32 content starts
            continue

        chapter = chapter_for_page(pg_num)
        # Flatten soft line breaks inside PDF page into clean readable text, then chunk with overlap
        normalized = re.sub(r"\s+", " ", raw).strip()
        step = 950
        window = 1150
        start = 0
        while start < len(normalized):
            end = min(len(normalized), start + window)
            if end < len(normalized):
                # Snap forward/back slightly to sentence or space boundary
                space_idx = normalized.rfind(" ", start + 700, end)
                if space_idx != -1:
                    end = space_idx
            piece = normalized[start:end].strip()
            if len(piece) >= 80:
                chunks.append({
                    "chunk_index": chunk_idx,
                    "book_title": "Sunder Lal, Adarsh, Pankaj — Textbook of Community Medicine (8th Ed, 2023)",
                    "chapter": chapter,
                    "page_number": pg_num,
                    "content": piece,
                })
                chunk_idx += 1
            if end >= len(normalized):
                break
            start = max(start + step, end - 180)

    page_count = len(doc)
    doc.close()
    return {
        "book_title": "Textbook of Community Medicine: Preventive and Social Medicine (8th Ed, 2023)",
        "authors": "Sunder Lal, Adarsh, Pankaj",
        "filename": pdf_path.name,
        "page_count": page_count,
        "total_characters": total_chars,
        "status": "INDEXED",
        "chunks": chunks,
    }


def inspect_park(pdf_path: Path) -> dict:
    doc = pymupdf.open(str(pdf_path))
    pages = len(doc)
    sample_chars = sum(len((doc[i].get_text("text") or "").strip()) for i in range(0, min(pages, 100), 10))
    doc.close()
    return {
        "book_title": "Park's Textbook of Preventive and Social Medicine (2023)",
        "authors": "K. Park",
        "filename": pdf_path.name,
        "page_count": pages,
        "status": "OCR_REQUIRED" if sample_chars < 200 else "INDEXED",
        "note": "Scanned PDF without embedded text layer; Tesseract OCR required before full-text chunking.",
    }


def index_docs_guides(docs_dir: Path) -> list[dict]:
    """Index institutional guidelines, checklist DOCX, and output template from docs/ strictly."""
    guide_chunks: list[dict] = []
    idx = 0
    for fn, title in [
        ("Coupled_MCQ_Guidelines_Community_Medicine.pdf", "Coupled MCQ Guidelines (Community Medicine)"),
        ("Output template for MCQs'.pdf", "Output Template for MCQs"),
    ]:
        p = docs_dir / fn
        if p.exists():
            d = pymupdf.open(str(p))
            for pg_i, page in enumerate(d, start=1):
                txt = re.sub(r"\s+", " ", page.get_text("text") or "").strip()
                if txt:
                    guide_chunks.append({
                        "chunk_index": idx,
                        "book_title": title,
                        "chapter": "Institutional Guideline",
                        "page_number": pg_i,
                        "content": txt[:1400],
                    })
                    idx += 1
            d.close()

    chk = docs_dir / "Coupled_MCQ_AI_Quality_Checklist_Community_Medicine.docx"
    if chk.exists():
        from docx import Document as DocxDoc
        docx_obj = DocxDoc(str(chk))
        lines = [p.text.strip() for p in docx_obj.paragraphs if p.text.strip()]
        for t in docx_obj.tables:
            for row in t.rows:
                row_txt = " | ".join(c.text.strip().replace("\n", " ") for c in row.cells if c.text.strip())
                if row_txt:
                    lines.append(row_txt)
        joined = "\n".join(lines)
        for offset in range(0, min(len(joined), 6000), 1200):
            guide_chunks.append({
                "chunk_index": idx,
                "book_title": "Coupled MCQ 15-Criterion Quality Checklist",
                "chapter": "Quality Assurance Protocol",
                "page_number": offset // 1200 + 1,
                "content": joined[offset : offset + 1200],
            })
            idx += 1
    return guide_chunks


def main() -> None:
    docs_dir = ROOT / "docs"
    sunder_pdfs = [p for p in docs_dir.glob("*.pdf") if "Sunder" in p.name]
    park_pdfs = [p for p in docs_dir.glob("*.pdf") if "Park" in p.name]

    catalog = []
    all_chunks = []

    if sunder_pdfs:
        s_data = index_sunder_lal(sunder_pdfs[0])
        all_chunks.extend(s_data["chunks"])
        catalog.append({k: v for k, v in s_data.items() if k != "chunks"} | {"chunk_count": len(s_data["chunks"])})
        print(f"Indexed {s_data['filename']}: {s_data['page_count']} pages -> {len(s_data['chunks'])} chunks")

    guide_chunks = index_docs_guides(docs_dir)
    all_chunks.extend(guide_chunks)
    print(f"Indexed {len(guide_chunks)} institutional guideline/checklist chunks strictly from docs/")

    if park_pdfs:
        p_info = inspect_park(park_pdfs[0])
        catalog.append(p_info)
        print(f"Cataloged {p_info['filename']}: {p_info['page_count']} pages -> status={p_info['status']}")

    out_payload = {"books": catalog, "chunks": all_chunks}
    out_path = ROOT / "backend" / "app" / "data" / "textbook_rag_index.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(out_payload, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {out_path} ({out_path.stat().st_size / 1024 / 1024:.2f} MB)")


if __name__ == "__main__":
    main()
