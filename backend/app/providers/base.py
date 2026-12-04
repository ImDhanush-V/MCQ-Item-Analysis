from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any


@dataclass
class ProviderStatus:
    provider: str
    model_id: str
    is_demo: bool
    connected: bool
    status_label: str
    base_url: str = ""
    config_errors: list[str] = field(default_factory=list)
    hardware_note: str = ""


class LLMProvider(ABC):
    @abstractmethod
    def status(self) -> ProviderStatus:
        """Inspect provider connectivity and configuration without exposing secrets."""

    @abstractmethod
    async def generate_json(self, system_prompt: str, user_prompt: str, context: dict[str, Any]) -> dict[str, Any]:
        """Call the model and return parsed JSON matching the MCQ generation schema."""
