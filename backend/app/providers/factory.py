from __future__ import annotations

from app.core.config import Settings, get_settings
from app.providers.base import LLMProvider
from app.providers.gemini_provider import GeminiProvider
from app.providers.mock_provider import MockProvider
from app.providers.openai_compatible_provider import OpenAICompatibleProvider


def get_llm_provider(provider_override: str | None = None, settings: Settings | None = None) -> LLMProvider:
    cfg = settings or get_settings()
    chosen = (provider_override or cfg.MODEL_PROVIDER or "mock").strip().lower()
    if chosen == "openai_compatible":
        return OpenAICompatibleProvider(cfg)
    if chosen == "gemini":
        return GeminiProvider(cfg)
    return MockProvider()
