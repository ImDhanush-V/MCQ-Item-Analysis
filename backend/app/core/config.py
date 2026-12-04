from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "MedQGen AI"
    API_PREFIX: str = "/api/v1"
    DATABASE_URL: str = f"sqlite:///{(ROOT_DIR / 'data' / 'medqgen.db').as_posix()}"
    JWT_SECRET: str = "medqgen-local-dev-secret-change-me"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Dual AI key configuration (MCQ Generation vs Item Analysis kept separate)
    MCQ_AI_API_KEY: str = ""
    MCQ_AI_MODEL: str = "gemini-3.5-flash-lite"
    ITEM_ANALYSIS_AI_API_KEY: str = ""
    AI_API_KEY: str = ""

    # Primary MedGemma / OpenAI-compatible / Mock abstraction
    MODEL_PROVIDER: str = "mock"  # mock | gemini | openai_compatible
    MODEL_ID: str = "google/medgemma-27b-text-it"
    MODEL_BASE_URL: str = "http://localhost:8000/v1"
    MODEL_API_KEY: str = ""
    HF_TOKEN: str = ""
    MODEL_TIMEOUT_SECONDS: int = 45
    MAX_MODEL_CONCURRENCY: int = 2

    # Independent Critic & Iterative Loop defaults (admin-configurable in DB)
    CRITIC_MODEL_PROVIDER: str = ""  # blank -> inherits MODEL_PROVIDER (flagged as same-model)
    CRITIC_MODEL_ID: str = ""
    MAX_REVISION_ITERATIONS: int = 3

    UPLOAD_DIR: str = str(ROOT_DIR / "data" / "uploads")
    EXPORT_DIR: str = str(ROOT_DIR / "data" / "exports")
    MAX_UPLOAD_MB: int = 25

    @property
    def effective_mcq_api_key(self) -> str:
        return (self.MCQ_AI_API_KEY or self.MODEL_API_KEY or "").strip()

    @property
    def effective_item_analysis_api_key(self) -> str:
        return (self.ITEM_ANALYSIS_AI_API_KEY or self.AI_API_KEY or "").strip()


@lru_cache
def get_settings() -> Settings:
    return Settings()
