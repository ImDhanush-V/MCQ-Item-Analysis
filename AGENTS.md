# AGENTS.md — MedQGen AI + Item Analysis Platform

## Project Overview
This repository hosts a unified medical education assessment platform with two modules selectable from the top two-button module switcher:
1. **MedQGen AI (Main Module)**: Medical competency-based MCQ generation platform with **Community Medicine (Indian MBBS — NMC Revised CBME Curriculum 2024: 20 topics, 136 competencies)** as the active pilot subject, admin-managed Central Knowledge Repository (with source versioning & guideline conflict detection), RAG retrieval, configurable rules engine, deterministic epidemiological/biostatistical calculation verifier, automated + critic validation, faculty review workflow, question bank, and exports.
2. **Item Analysis (Sub-module)**: Browser-based psychometric evaluation of MCQ exams (Cronbach's alpha, Difficulty Index P on non-blank respondents, Discrimination Index DI, whole-group Distractor Efficiency, Excel/PDF export, and Item Analysis AI revision advisor).

## Dual AI API Key Isolation
- **Item Analysis AI**: Reads `ITEM_ANALYSIS_AI_API_KEY` (falling back to `AI_API_KEY` in `.env`).
- **MCQ Generation AI**: Reads `MCQ_AI_API_KEY` (or `MODEL_API_KEY` / local vLLM endpoint when `MODEL_PROVIDER=openai_compatible`, or runs visibly labelled `DEMO MODE` when `MODEL_PROVIDER=mock`).
- Never expose API keys, `HF_TOKEN`, or `.env` secrets to the frontend or logs.

## Medical, Curriculum & Knowledge Governance Rules
- Active initial subject: **Community Medicine (`COMM`)**; database and architecture remain subject-independent for future departments (Pharmacology, Pathology, Anatomy, Physiology, Microbiology, Medicine, Surgery).
- **Never invent or paraphrase official NMC competency IDs or wording.** Imported records enter `PENDING_VERIFICATION` until verified by faculty/admin. Sample competencies must be visibly labelled as `[SAMPLE - NOT OFFICIAL NMC]`.
- **Keep NMC domains & learning levels separate from cognitive classifications.** Preserve NMC domains (`Knowledge`, `Skills`, `Attitude`, `Communication`) and NMC levels (`Knows`, `Knows How`, `Shows How`, `Performs`) separately from cognitive classifications (`Recall`, `Understanding`, `Application`, `Analysis`, `Data interpretation`). Do not assume `Shows How` / `Performs` / `Communication` / `Skills` competencies can be assessed by MCQs.
- **Administrator-only Central Knowledge Repository.** Faculty select from verified central sources; only admins upload, version, supersede, or resolve conflicting guidelines.
- **Deterministic calculation verification.** Never rely solely on an LLM for Epidemiology, Screening, Biostatistics, or Demography calculations; verify mathematically via `backend/app/engine/calc_engine.py` with explicit denominators, units, and time periods.
- **Human-in-the-loop required.** No AI-generated question enters the approved Question Bank without explicit faculty review and approval.
- **No clinical care / no patient PHI.** Only authorized educational material may be uploaded.

## Hardware & Model Safety Rules
- Primary experimental open-weight model: `google/medgemma-27b-text-it` (hosted separately via vLLM or OpenAI-compatible inference server).
- Never automatically download 27B weights, launch GPU training, or assume local GPU VRAM. Run `python scripts/hardware_check.py` first.
- Every UI workflow must remain 100% testable locally using the visibly labelled `DEMO MODE` mock provider or API key without downloading MedGemma.

## Development Workflow Rules
- Do not push changes to GitHub unless explicitly requested by the user.
- Keep `npm run typecheck`, `npm run build`, and backend `pytest` passing after changes.
