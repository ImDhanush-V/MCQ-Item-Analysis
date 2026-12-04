from __future__ import annotations

from fastapi import APIRouter

from app.core.config import get_settings
from app.providers.factory import get_llm_provider

router = APIRouter(prefix="/models", tags=["models"])


@router.get("/status")
def model_status(provider: str | None = None):
    settings = get_settings()
    active = get_llm_provider(provider, settings)
    st = active.status()
    return {
        "active_provider": st.__dict__,
        "dual_api_keys": {
            "mcq_generation_key_configured": bool(settings.effective_mcq_api_key),
            "item_analysis_key_configured": bool(settings.effective_item_analysis_api_key),
        },
        "target_self_hosted_model": settings.MODEL_ID,
        "vllm_endpoint": settings.MODEL_BASE_URL,
        "available_providers": [
            get_llm_provider("mock", settings).status().__dict__,
            get_llm_provider("gemini", settings).status().__dict__,
            get_llm_provider("openai_compatible", settings).status().__dict__,
        ],
    }
