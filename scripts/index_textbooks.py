"""Index Community Medicine textbooks from docs/ into structured JSON chunks.

- K. Park (27th Ed, 2023): Primary textbook (parallel Tesseract OCR on scanned pages 1..1032).
- Sunder Lal, Adarsh, Pankaj (8th Ed, 2023): Reference textbook (selectable PDF text).
- Institutional guides, output template, and 15-criterion checklist from docs/.
"""
from __future__ import annotations

import concurrent.futures
import json
import os
import re
import sys
import time
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

PARK_BOOK_TITLE = "K. Park — Park's Textbook of Preventive and Social Medicine (27th Ed, 2023)"
SUNDER_BOOK_TITLE = "Sunder Lal, Adarsh, Pankaj — Textbook of Community Medicine (8th Ed, 2023)"

PARK_CHAPTERS: list[tuple[int, str]] = [
    (1, "1. Man and Medicine: Towards Health for All"),
    (13, "2. Concept of Health and Disease"),
    (54, "3. Principles of Epidemiology and Epidemiologic Methods"),
    (146, "4. Screening for Disease"),
    (159, "5. Epidemiology of Communicable Diseases"),
    (413, "6. Epidemiology of Chronic Non-Communicable Diseases and Conditions"),
    (472, "7. Health Programmes in India"),
    (554, "8. Demography and Family Planning"),
    (596, "9. Preventive Medicine in Obstetrics, Paediatrics and Geriatrics"),
    (692, "10. Health Care of the Community"),
    (723, "11. Nutrition and Health"),
    (783, "12. Medicine and Social Sciences"),
    (820, "13. Tribal Health in India"),
    (824, "14. Sustainable Development Goals"),
    (832, "15. Environment and Health"),
    (915, "16. Hospital Waste Management"),
    (921, "17. Disaster Management"),
    (930, "18. Occupational Health"),
    (947, "19. Genetics and Health"),
    (957, "20. Mental Health"),
    (967, "21. Health Information and Basic Medical Statistics"),
    (982, "22. Communication for Health Education"),
    (996, "23. Health Planning and Management"),
    (1012, "24. Essential Medicines and Counterfeit Medicines"),
    (1025, "25. International Health"),
]

TESSERACT_EXE = r"C:\Program Files\Tesseract-OCR\tesseract.exe"


def _clean(text: str) -> str:
    text = text.replace("\x00", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _chunk_page_text(
    text: str,
    book_title: str,
    chapter: str,
    page_number: int,
    start_chunk_idx: int,
    step: int = 950,
    window: int = 1150,
    overlap: int = 180,
) -> list[dict]:
    normalized = re.sub(r"\s+", " ", text).strip()
    if len(normalized) < 100:
        return []
    out: list[dict] = []
    idx = start_chunk_idx
    pos = 0
    while pos < len(normalized):
        end = min(len(normalized), pos + window)
        if end < len(normalized):
            space_idx = normalized.rfind(" ", pos + int(window * 0.65), end)
            if space_idx != -1:
                end = space_idx
        piece = normalized[pos:end].strip()
        if len(piece) >= 80:
            out.append({
                "chunk_index": idx,
                "book_title": book_title,
                "chapter": chapter,
                "page_number": page_number,
                "content": piece,
            })
            idx += 1
        if end >= len(normalized):
            break
        pos = max(pos + step, end - overlap)
    return out


def _park_chapter_for_page(printed_page: int) -> str:
    cur = PARK_CHAPTERS[0][1]
    for start_pg, title in PARK_CHAPTERS:
        if start_pg <= printed_page:
            cur = title
        else:
            break
    return cur


def _ocr_park_batch(args: tuple[str, list[int]]) -> list[tuple[int, str]]:
    pdf_str, pdf_indices = args
    os.environ["OMP_THREAD_LIMIT"] = "1"
    import pytesseract
    from PIL import Image

    if Path(TESSERACT_EXE).exists():
        pytesseract.pytesseract.tesseract_cmd = TESSERACT_EXE

    doc = pymupdf.open(pdf_str)
    results: list[tuple[int, str]] = []
    for pdf_idx in pdf_indices:
        pix = doc[pdf_idx].get_pixmap(dpi=135, colorspace=pymupdf.csGRAY)
        img = Image.frombytes("L", [pix.width, pix.height], pix.samples)
        txt = pytesseract.image_to_string(img, config="--psm 3")
        results.append((pdf_idx, _clean(txt)))
    doc.close()
    return results


def index_park_ocr(pdf_path: Path, workers: int = 12) -> dict:
    doc = pymupdf.open(str(pdf_path))
    total_pages = len(doc)
    doc.close()

    # PDF page index 4 -> printed p. 1; index 1036 -> printed p. 1033 (stop before abbreviations/index)
    target_indices = [i for i in range(4, min(total_pages, 1037))]
    batch_size = max(8, (len(target_indices) + workers - 1) // workers)
    batches = [
        (str(pdf_path), target_indices[i : i + batch_size])
        for i in range(0, len(target_indices), batch_size)
    ]

    t0 = time.time()
    page_texts: dict[int, str] = {}
    with concurrent.futures.ProcessPoolExecutor(max_workers=workers) as pool:
        for batch_res in pool.map(_ocr_park_batch, batches):
            for pdf_idx, txt in batch_res:
                page_texts[pdf_idx] = txt

    chunks: list[dict] = []
    chunk_idx = 0
    total_chars = 0
    for pdf_idx in sorted(page_texts):
        printed_pg = pdf_idx - 3
        txt = page_texts[pdf_idx]
        total_chars += len(txt)
        chapter = _park_chapter_for_page(printed_pg)
        page_chunks = _chunk_page_text(
            txt,
            book_title=PARK_BOOK_TITLE,
            chapter=chapter,
            page_number=printed_pg,
            start_chunk_idx=chunk_idx,
            step=1080,
            window=1180,
            overlap=120,
        )
        chunks.extend(page_chunks)
        chunk_idx += len(page_chunks)

    print(f"OCR indexed Park in {time.time() - t0:.1f}s -> {len(chunks)} chunks ({total_chars} chars)")
    return {
        "book_title": "Park's Textbook of Preventive and Social Medicine (27th Ed, 2023)",
        "authors": "K. Park",
        "role": "primary",
        "filename": pdf_path.name,
        "page_count": total_pages,
        "total_characters": total_chars,
        "status": "INDEXED",
        "chunks": chunks,
    }


def index_sunder_lal(pdf_path: Path) -> dict:
    doc = pymupdf.open(str(pdf_path))
    toc = doc.get_toc()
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
            continue
        chapter = chapter_for_page(pg_num)
        page_chunks = _chunk_page_text(
            raw,
            book_title=SUNDER_BOOK_TITLE,
            chapter=chapter,
            page_number=pg_num,
            start_chunk_idx=chunk_idx,
            step=1020,
            window=1150,
            overlap=150,
        )
        chunks.extend(page_chunks)
        chunk_idx += len(page_chunks)

    page_count = len(doc)
    doc.close()
    return {
        "book_title": "Textbook of Community Medicine: Preventive and Social Medicine (8th Ed, 2023)",
        "authors": "Sunder Lal, Adarsh, Pankaj",
        "role": "reference",
        "filename": pdf_path.name,
        "page_count": page_count,
        "total_characters": total_chars,
        "status": "INDEXED",
        "chunks": chunks,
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
    park_pdfs = [p for p in docs_dir.glob("*.pdf") if "Park" in p.name]
    sunder_pdfs = [p for p in docs_dir.glob("*.pdf") if "Sunder" in p.name]

    catalog = []
    all_chunks = []

    if park_pdfs:
        p_data = index_park_ocr(park_pdfs[0], workers=min(14, os.cpu_count() or 8))
        all_chunks.extend(p_data["chunks"])
        catalog.append({k: v for k, v in p_data.items() if k != "chunks"} | {"chunk_count": len(p_data["chunks"])})
        print(f"Primary Textbook Indexed ({p_data['filename']}): {p_data['page_count']} pages -> {len(p_data['chunks'])} chunks")

    if sunder_pdfs:
        s_data = index_sunder_lal(sunder_pdfs[0])
        all_chunks.extend(s_data["chunks"])
        catalog.append({k: v for k, v in s_data.items() if k != "chunks"} | {"chunk_count": len(s_data["chunks"])})
        print(f"Reference Textbook Indexed ({s_data['filename']}): {s_data['page_count']} pages -> {len(s_data['chunks'])} chunks")

    guide_chunks = index_docs_guides(docs_dir)
    all_chunks.extend(guide_chunks)
    print(f"Indexed {len(guide_chunks)} institutional guideline/checklist chunks strictly from docs/")

    out_payload = {"books": catalog, "chunks": all_chunks}
    out_path = ROOT / "backend" / "app" / "data" / "textbook_rag_index.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(out_payload, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {out_path} ({out_path.stat().st_size / 1024 / 1024:.2f} MB)")


if __name__ == "__main__":
    main()
