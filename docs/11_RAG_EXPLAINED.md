# 11 — Retrieval-Augmented Generation (RAG) Explained with Community Medicine

## Why RAG Instead of Fine-Tuning on Textbooks?
If you ask a language model from memory about Indian National Health Programmes (like NTEP tuberculosis regimens or UIP immunization schedules), it can mix up outdated guidelines or invent statistics. **RAG** retrieves exact, current pages from your administrator-verified Central Knowledge Repository at question-generation time.

## Step-by-Step Community Medicine Example (Screening 2×2 & NTEP)
1. **Admin uploads a central document** (e.g., *NTEP Technical Operational Guideline 2024* or a Community Medicine textbook chapter on Screening) via `POST /api/v1/documents/upload`.
2. **Extraction & Chunking** (`backend/app/services/document_processor.py`): `pymupdf` reads text page-by-page, checks whether OCR is needed, and splits content into overlapping chunks preserving `page_number`, `chapter`, `issuing_authority`, and `effective_date`.
3. **Superseding Outdated Programmes**: When MoHFW updates a guideline, the administrator uploads the new PDF with `supersedes_document_id`. The older document is marked `SUPERSEDED` and excluded from `retrieve_passages()` (`backend/app/services/retrieval_service.py`).
4. **Faculty clicks Generate**: For competency `SAMPLE-CM-SCR-01` (*Screening validity*), `retrieve_passages()` scores chunks using TF-IDF cosine + keyword overlap + Indian guideline authority bonus and passes only `ACTIVE` chunks into `build_mcq_prompts()`.
5. **Insufficient Evidence Guard**: If no indexed chunks pass the threshold, the backend stops and returns `INSUFFICIENT_SOURCE_EVIDENCE` instead of inventing facts.

## Practical Exercise
1. Start the backend (`uvicorn app.main:app --app-dir backend --port 8001 --reload`).
2. In the **Dashboard**, click **Load & Index Sample Notes**.
3. Open **Generate MCQs**, pick topic *Screening and diagnostic tests*, select `SAMPLE-CM-SCR-01`, and generate an MCQ. Inspect the cited page excerpt in **Review & Bank**!
