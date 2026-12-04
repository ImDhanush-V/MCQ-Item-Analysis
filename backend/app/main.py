from __future__ import annotations

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import admin, analytics, auth, benchmarks, competencies, documents, exports, generation, models, questions, rules
from app.core.config import get_settings
from app.database.base import Base
from app.database.seed import seed_initial_data
from app.database.session import SessionLocal, engine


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

    origins = [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins or ["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health")
    def health():
        return {"status": "ok", "app": settings.APP_NAME}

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
