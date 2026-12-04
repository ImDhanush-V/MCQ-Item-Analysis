from __future__ import annotations

import hashlib
import re
from pathlib import Path
from typing import Any

from docx import Document as DocxDocument


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def clean_text(raw: str) -> str:
    text = raw.replace("\x00", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _detect_heading(text: str, current_chapter: str) -> str:
    for line in text.splitlines()[:6]:
        s = line.strip()
        if re.match(r"^(chapter\s+\d+|section\s+\d+|\d+\.\s+[A-Z]).{3,80}$", s, re.IGNORECASE):
            return s[:200]
    return current_chapter


def extract_pages(file_path: Path, file_type: str) -> tuple[list[tuple[int, str]], bool, dict[str, Any]]:
    """Extract (page_number, text) pairs plus ocr_required flag and processing metrics."""
    ext = file_type.lower().lstrip(".")
    pages: list[tuple[int, str]] = []
    ocr_required = False
    tables_detected = 0
    figures_detected = 0

    if ext == "pdf":
        try:
            import pymupdf
            doc = pymupdf.open(file_path)
            try:
                empty_pages = 0
                for idx, page in enumerate(doc, start=1):
                    txt = clean_text(page.get_text("text") or "")
                    images = page.get_images(full=False)
                    figures_detected += len(images)
                    if len(txt) < 25:
                        empty_pages += 1
                    pages.append((idx, txt))
                if len(doc) > 0 and empty_pages / len(doc) > 0.6:
                    ocr_required = True
            finally:
                doc.close()
        except Exception:
            from PyPDF2 import PdfReader
            reader = PdfReader(str(file_path))
            empty_pages = 0
            for idx, page in enumerate(reader.pages, start=1):
                txt = clean_text(page.extract_text() or "")
                if len(txt) < 25:
                    empty_pages += 1
                pages.append((idx, txt))
            if len(reader.pages) > 0 and empty_pages / len(reader.pages) > 0.6:
                ocr_required = True
    elif ext == "docx":
        d = DocxDocument(str(file_path))
        paras = [clean_text(p.text) for p in d.paragraphs if clean_text(p.text)]
        tables_detected = len(d.tables)
        for t in d.tables:
            for row in t.rows:
                row_txt = " | ".join(clean_text(c.text) for c in row.cells if clean_text(c.text))
                if row_txt:
                    paras.append(row_txt)
        # Paginate logically every ~25 paragraphs for DOCX traceability
        for i in range(0, max(1, len(paras)), 25):
            pages.append((i // 25 + 1, "\n".join(paras[i : i + 25])))
    else:
        raw = clean_text(file_path.read_text(encoding="utf-8", errors="ignore"))
        lines = raw.splitlines()
        for i in range(0, max(1, len(lines)), 45):
            pages.append((i // 45 + 1, "\n".join(lines[i : i + 45])))

    report = {
        "page_count": len(pages),
        "ocr_required": ocr_required,
        "tables_detected": tables_detected,
        "figures_detected": figures_detected,
        "selectable_characters": sum(len(t) for _, t in pages),
    }
    return pages, ocr_required, report


def chunk_pages(
    pages: list[tuple[int, str]],
    *,
    topic: str = "",
    max_chars: int = 1100,
    overlap_chars: int = 180,
) -> list[dict[str, Any]]:
    """Split extracted pages into overlapping semantic chunks preserving page & chapter metadata."""
    chunks: list[dict[str, Any]] = []
    current_chapter = "Community Medicine Core"
    idx = 0

    for page_num, text in pages:
        if not text.strip():
            continue
        current_chapter = _detect_heading(text, current_chapter)
        paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
        buf = ""
        for para in paragraphs:
            if len(buf) + len(para) + 2 <= max_chars:
                buf = f"{buf}\n\n{para}".strip()
            else:
                if buf:
                    chunks.append({
                        "chunk_index": idx,
                        "chapter": current_chapter,
                        "section": current_chapter,
                        "topic": topic or current_chapter,
                        "page_number": page_num,
                        "content": buf,
                        "token_estimate": max(1, len(buf) // 4),
                    })
                    idx += 1
                tail = buf[-overlap_chars:] if len(buf) > overlap_chars else ""
                buf = f"{tail}\n\n{para}".strip()
        if buf:
            chunks.append({
                "chunk_index": idx,
                "chapter": current_chapter,
                "section": current_chapter,
                "topic": topic or current_chapter,
                "page_number": page_num,
                "content": buf,
                "token_estimate": max(1, len(buf) // 4),
            })
            idx += 1
    return chunks
