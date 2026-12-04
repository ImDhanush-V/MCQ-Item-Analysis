# 01 — System Architecture

```mermaid
flowchart LR
  User["Faculty / Admin Browser"] --> Switcher["2-Button Module Switcher (src/App.tsx)"]
  Switcher -->|"Main Module"| MedUI["MedQGen UI (MedQGenModule.tsx)"]
  Switcher -->|"Sub-module"| ItemUI["Item Analysis UI (Workspace/Results)"]

  ItemUI -->|"POST /api/ai (ITEM_ANALYSIS_AI_API_KEY)"| ViteAI["Vite Local AI Middleware (server/ai-core.ts)"]
  MedUI -->|"/api/v1/* proxy"| FastAPI["FastAPI Backend (backend/app/main.py)"]

  FastAPI --> Auth["PBKDF2 Auth & RBAC"]
  FastAPI --> Repo["Central Knowledge Repo (Admin Only)"]
  FastAPI --> RAG["Hybrid Retrieval (retrieval_service.py)"]
  FastAPI --> Calc["Deterministic Math (calc_engine.py)"]
  FastAPI --> Loop["5-Stage Iterative Quality Loop"]
  Loop --> DB[("SQLite Local / PostgreSQL + pgvector")]
  Loop --> Providers["LLM Provider: DEMO MODE | Gemini | MedGemma vLLM"]
```

## Key Source Files
- Frontend Module Switcher: `src/components/site/ModuleSwitcher.tsx`, `src/App.tsx`
- MedQGen Frontend: `src/components/medqgen/MedQGenModule.tsx`, `src/lib/medqgen.ts`
- Backend Entry & Config: `backend/app/main.py`, `backend/app/core/config.py`
- Database Models & Seed: `backend/app/models/__init__.py`, `backend/app/database/seed.py`
- Calculation Engine: `backend/app/engine/calc_engine.py`
- Iterative Quality Loop: `backend/app/engine/iterative_loop.py`
