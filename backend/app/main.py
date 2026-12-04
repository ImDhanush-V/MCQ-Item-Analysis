from __future__ import annotations

from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from app.api import admin, analytics, auth, benchmarks, competencies, documents, exports, generation, models, questions, rules
from app.core.config import get_settings
from app.database.base import Base
from app.database.seed import seed_initial_data
from app.database.session import SessionLocal, engine
from app.providers.factory import get_llm_provider


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title=settings.APP_NAME, version="1.0.0", lifespan=lifespan)

    # Compress API responses > 500 bytes (GZip)
    app.add_middleware(GZipMiddleware, minimum_size=500)

    origins = [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins or ["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def add_cache_headers(request: Request, call_next):
        response = await call_next(request)
        if request.method == "GET" and response.status_code == 200:
            path = request.url.path
            if any(k in path for k in ("/competencies", "/rules", "/analytics/dashboard", "/health")):
                response.headers.setdefault("Cache-Control", "public, max-age=60, stale-while-revalidate=300")
        return response

    @app.get("/health")
    def health():
        return {"status": "ok", "app": settings.APP_NAME}

    @app.get("/api/ai")
    def api_ai_status():
        prov = get_llm_provider(None, settings).status()
        return {
            "ok": True,
            "configured": bool(settings.ITEM_ANALYSIS_AI_API_KEY or settings.AI_API_KEY or settings.MCQ_AI_API_KEY),
            "provider": prov.provider,
            "model": prov.model_id,
            "backendFallback": True,
        }

    @app.post("/api/ai")
    async def api_ai_fallback():
        return JSONResponse(
            status_code=503,
            content={
                "error": "Requests to /api/ai should be routed through Vite (`npm run dev` / `npm run preview`) or Nginx AI gateway.",
            },
        )

    for r in (
        auth.router,
        documents.router,
        competencies.router,
        rules.router,
        generation.router,
        questions.router,
        exports.router,
        models.router,
        analytics.router,
        admin.router,
        benchmarks.router,
    ):
        app.include_router(r, prefix=settings.API_PREFIX)

    return app


app = create_app()
