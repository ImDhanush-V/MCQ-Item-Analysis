# 18 — Autonomous 5-Stage Iterative Quality Loop (`backend/app/engine/iterative_loop.py`)

```mermaid
flowchart TD
  Gen["1. GENERATOR (Topic + Verified Competency + RAG + Rules)"] --> Crit["2. INDEPENDENT CRITIC (Structured JSON vs Quality Criteria)"]
  Crit --> Rev["3. REVISER (Fixes weaknesses without flipping verified key)"]
  Rev --> Det["4. DETERMINISTIC VALIDATOR (Structure, Citations, Math, Duplicates)"]
  Det --> Gate{"5. QUALITY GATE"}
  Gate -->|"PASS"| Queue["Faculty Review Queue (PENDING_FACULTY_REVIEW)"]
  Gate -->|"REVISE & iter < max_iterations"| Crit
  Gate -->|"CRITICAL AMBIGUITY / MAX ITERATIONS"| Human["Human Review Required (Faculty Queue)"]
```

## Key Protections
- **Draft Quality Policy First**: Until an administrator sets final thresholds and clicks **Activate Policy**, the quality policy runs in `DRAFT` experimental mode so no false production quality claim is made.
- **Critic Independence Transparency**: Each `QuestionIteration` records `generator_model`, `critic_model`, and `critic_independent` (`False` when the same model/DEMO provider runs both stages).
- **Bounded Loop**: Stops automatically at `PASS`, `HUMAN_REVIEW_REQUIRED`, or `max_iterations` (admin-configurable, default `3`).
- **Full Auditability**: Every iteration draft, critic JSON finding, weakness list, score, and validator check is saved in `question_iterations` and viewable in **Review & Bank → Iteration History**.
