from __future__ import annotations

import json
import re
from typing import Any

import httpx

from app.core.config import Settings
from app.providers.base import LLMProvider, ProviderStatus


def _strip_fence(text: str) -> str:
    t = text.strip()
    m = re.match(r"^```(?:json)?\s*([\s\S]*?)\s*```$", t, flags=re.IGNORECASE)
    return m.group(1).strip() if m else t


class OpenAICompatibleProvider(LLMProvider):
    """Connects to a self-hosted inference server such as vLLM serving google/medgemma-27b-text-it."""

    def __init__(self, settings: Settings):
        self.settings = settings
        self.base_url = settings.MODEL_BASE_URL.rstrip("/")
        self.model_id = settings.MODEL_ID
        self.api_key = settings.effective_mcq_api_key

    def status(self) -> ProviderStatus:
        errors: list[str] = []
        connected = False
        label = "Inference Server Unreachable"
        try:
            headers = {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}
            r = httpx.get(f"{self.base_url}/models", headers=headers, timeout=2.5)
            if r.status_code == 200:
                connected = True
                label = f"Connected to {self.base_url}"
            else:
                errors.append(f"GET {self.base_url}/models returned HTTP {r.status_code}")
        except Exception as exc:
            errors.append(f"Cannot reach {self.base_url} ({exc.__class__.__name__}). Start vLLM separately on your GPU server.")
        return ProviderStatus(
            provider="openai_compatible",
            model_id=self.model_id,
            is_demo=False,
            connected=connected,
            status_label=label,
            base_url=self.base_url,
            config_errors=errors,
            hardware_note=f"Target self-hosted model: {self.model_id} (requires GPU server when hosted via vLLM).",
        )

    async def generate_json(self, system_prompt: str, user_prompt: str, context: dict[str, Any]) -> dict[str, Any]:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        async with httpx.AsyncClient(timeout=self.settings.MODEL_TIMEOUT_SECONDS) as client:
            resp = await client.post(
                f"{self.base_url}/chat/completions",
                headers=headers,
                json={
                    "model": self.model_id,
                    "temperature": 0.2,
                    "max_tokens": 2400,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                },
            )
            if resp.status_code >= 400:
                raise RuntimeError(f"Model endpoint error ({resp.status_code}): {resp.text[:240]}")
            payload = resp.json()
            raw = _strip_fence(str(payload["choices"][0]["message"]["content"]))
            return json.loads(raw)
