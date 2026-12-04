# 00 — Project Overview: MedQGen AI (Community Medicine) + Item Analysis

## What This Platform Does
- **Main Module (`MedQGen AI`)**: Helps medical college faculty generate competency-aligned Community Medicine MCQs grounded strictly in administrator-curated central textbooks and current Indian public-health guidelines (MoHFW, ICMR, NTEP, UIP).
- **Sub-module (`Item Analysis`)**: Helps teachers evaluate completed exam Excel sheets (Cronbach's alpha, Difficulty Index $P$ using non-blank respondents, Discrimination $DI$, Non-Functional Distractors) using an isolated Item Analysis AI key.

## Why Separate Dual API Keys?
In `.env`:
- `ITEM_ANALYSIS_AI_API_KEY` (falling back to `AI_API_KEY`) is strictly scoped to Item Analysis per-question revision suggestions (`server/ai-core.ts`).
- `MCQ_AI_API_KEY` (and `MODEL_PROVIDER` / `MODEL_BASE_URL` for `google/medgemma-27b-text-it`) powers MedQGen AI MCQ Generation (`backend/app/providers/`).

## Key Curriculum Guardrails (Community Medicine — NMC CBME 2024)
- **No invented competencies**: Official `CM1.1`..`CM20.x` records must be imported from the NMC document into `PENDING_VERIFICATION` and verified by admin/faculty.
- **NMC Levels vs Cognitive Levels**: NMC levels (`Knows`, `Knows How`, `Shows How`, `Performs`) and domains (`Knowledge`, `Skills`, `Attitude`, `Communication`) are stored separately from cognitive classifications (`Recall`, `Understanding`, `Application`, `Analysis`, `Data interpretation`). Practical/communication competencies are marked non-MCQ assessable.
- **Human approval mandatory**: Even when the autonomous loop returns `PASS`, every question stays in `PENDING_FACULTY_REVIEW` until a faculty member approves it.
