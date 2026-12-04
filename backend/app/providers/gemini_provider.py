from __future__ import annotations

import json
import re
from typing import Any

import httpx

from app.core.config import Settings
from app.providers.base import LLMProvider, ProviderStatus

GEMINI_FALLBACKS = [
    "gemini-3.5-flash-lite",
    "gemini-3-flash-preview",
    "gemini-3.1-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3.5-flash",
    "gemini-flash-latest",
]


def _strip_fence(text: str) -> str:
    t = text.strip()
    m = re.match(r"^```(?:json)?\s*([\s\S]*?)\s*```$", t, flags=re.IGNORECASE)
    return m.group(1).strip() if m else t


class GeminiProvider(LLMProvider):
    """Calls Google Gemini REST API using MCQ_AI_API_KEY exclusively."""

    def __init__(self, settings: Settings):
        self.settings = settings
        self.api_key = settings.effective_mcq_api_key
        self.model = settings.MCQ_AI_MODEL or GEMINI_FALLBACKS[0]

    def status(self) -> ProviderStatus:
        errors: list[str] = []
        if not self.api_key:
            errors.append("MCQ_AI_API_KEY is not set in .env (kept separate from ITEM_ANALYSIS_AI_API_KEY).")
        return ProviderStatus(
            provider="gemini",
            model_id=self.model,
            is_demo=False,
            connected=bool(self.api_key),
            status_label="Gemini API Configured" if self.api_key else "Missing MCQ_AI_API_KEY",
            base_url="https://generativelanguage.googleapis.com/v1beta",
            config_errors=errors,
            hardware_note="Cloud inference via Google Gemini; no local GPU VRAM required.",
        )

    async def generate_json(self, system_prompt: str, user_prompt: str, context: dict[str, Any]) -> dict[str, Any]:
        if not self.api_key:
            raise RuntimeError("MCQ_AI_API_KEY is missing in .env.")

        models = [self.settings.MCQ_AI_MODEL] if self.settings.MCQ_AI_MODEL else GEMINI_FALLBACKS
        last_err = ""
        async with httpx.AsyncClient(timeout=self.settings.MODEL_TIMEOUT_SECONDS) as client:
            for model in models:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={self.api_key}"
                resp = await client.post(
                    url,
                    json={
                        "systemInstruction": {"parts": [{"text": system_prompt}]},
                        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                        "generationConfig": {
                            "temperature": 0.2,
                            "maxOutputTokens": 2400,
                            "responseMimeType": "application/json",
                        },
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                    raw = _strip_fence("".join(p.get("text", "") for p in parts))
                    return json.loads(raw)
                last_err = f"HTTP {resp.status_code}: {resp.text[:200]}"
                if resp.status_code not in (404, 429, 503):
                    break
        raise RuntimeError(f"Gemini generation failed ({last_err})")
