# MedQGen AI Learning Roadmap (Community Medicine Pilot)

Welcome to the beginner-friendly learning centre inside the repository! Everything you learn here links directly to real source files in this codebase.

## Two Modules in One Platform
1. **MedQGen AI (Main Module)**: Competency-based MCQ generation for Indian MBBS **Community Medicine (NMC CBME 2024: 20 topics, 136 competencies)** using a Central Knowledge Repository, RAG retrieval, deterministic epidemiological/biostatistical verification, and an autonomous **Generator -> Critic -> Reviser -> Validator -> Quality Gate** loop.
2. **Item Analysis (Standalone Sub-module)**: Browser-based psychometric exam evaluator (Cronbach's alpha, respondent-based Difficulty $P$, Discrimination $DI$, whole-group Distractor Efficiency, and Item Analysis AI revision advisor).

## Recommended Reading Order
1. [00_PROJECT_OVERVIEW.md](./00_PROJECT_OVERVIEW.md) — Goals, dual-module structure, dual API keys, and NMC Community Medicine rules.
2. [01_SYSTEM_ARCHITECTURE.md](./01_SYSTEM_ARCHITECTURE.md) — How React, Vite, FastAPI, SQLite/PostgreSQL, and AI providers communicate.
3. [11_RAG_EXPLAINED.md](./11_RAG_EXPLAINED.md) — Step-by-step Community Medicine RAG walkthrough (e.g., Screening 2x2 and NTEP guidelines).
4. [17_RULES_ENGINE.md](./17_RULES_ENGINE.md) — Priority hierarchy, JSON rules, and deterministic Python calculation verification (`calc_engine.py`).
5. [18_ITERATIVE_QUALITY_LOOP.md](./18_ITERATIVE_QUALITY_LOOP.md) — How the autonomous Critic, Reviser, Validator, Quality Policy, and Faculty Review work together.
6. [HARDWARE_REPORT.md](./HARDWARE_REPORT.md) — Your local Windows hardware diagnostic and MedGemma 27B deployment notes.
7. [GLOSSARY.md](./GLOSSARY.md) — Plain-English explanations of RAG, Embeddings, pgvector, LoRA, Competency vs Cognitive Level, and Psychometrics.
