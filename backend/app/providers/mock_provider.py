from __future__ import annotations

from typing import Any

from app.providers.base import LLMProvider, ProviderStatus


class MockProvider(LLMProvider):
    """Visibly labelled DEMO MODE provider for offline Community Medicine testing.

    Uses retrieved central knowledge passages and deterministic calculation outputs
    so end-to-end RAG, validation, faculty review, and exports work without GPU weights.
    """

    def status(self) -> ProviderStatus:
        return ProviderStatus(
            provider="mock",
            model_id="demo-mock-community-med-v1",
            is_demo=True,
            connected=True,
            status_label="DEMO MODE (Offline Deterministic Provider)",
            hardware_note="Runs on CPU without GPU. Demo items are visibly badged and require faculty review.",
        )

    async def generate_json(self, system_prompt: str, user_prompt: str, context: dict[str, Any]) -> dict[str, Any]:
        passages: list[dict[str, Any]] = context.get("passages", [])
        competency_code = str(context.get("competency_code", "SAMPLE-CM"))
        competency_desc = str(context.get("competency_description", "Community Medicine competency"))
        cognitive = str(context.get("cognitive_level", "Application"))
        difficulty = str(context.get("difficulty", "Moderate"))
        q_type = str(context.get("question_type", "Epidemiological application"))
        n_options = int(context.get("n_options", 4))
        calc = context.get("calculation_result")

        if not passages:
            return {
                "insufficient_evidence": True,
                "reason": "DEMO MODE: No matching active Community Medicine passages were retrieved.",
                "questions": [],
            }

        top = passages[0]
        snippet = str(top.get("content", "")).strip()
        first_sentence = snippet.split(".")[0][:170].strip() or "the retrieved public-health source"
        book = top.get("book_title") or "Central Knowledge Source"
        page = top.get("page_number", 1)
        chapter = top.get("chapter") or top.get("topic") or "Community Medicine"
        option_letters = ["A", "B", "C", "D", "E"][: max(4, min(5, n_options))]

        # Calculation-verified Community Medicine question if calc payload was passed
        if calc and calc.get("metrics"):
            metrics = calc["metrics"]
            primary_key, primary_val = next(iter(metrics.items()))
            unit = calc.get("units", "")
            working = calc.get("working", "")
            stem = (
                f"[DEMO MODE] Under {competency_code} ({q_type}), given inputs {calc.get('inputs')}, "
                f"what is the exact {primary_key.replace('_', ' ')} ({unit})?"
            )
            options = [
                {"option_id": "A", "text": f"{round(float(primary_val) * 0.72, 2)} {unit}".strip()},
                {"option_id": "B", "text": f"{primary_val} {unit}".strip()},
                {"option_id": "C", "text": f"{round(float(primary_val) * 1.28, 2)} {unit}".strip()},
                {"option_id": "D", "text": f"{round(float(primary_val) * 0.5, 2)} {unit}".strip()},
            ]
            if len(option_letters) == 5:
                options.append({"option_id": "E", "text": f"{round(float(primary_val) * 1.5, 2)} {unit}".strip()})
            explanation = f"[DEMO MODE] Python-verified calculation: {working}. Source reference: {book} (p. {page})."
        else:
            stem = (
                f"[DEMO MODE] In a primary healthcare / public-health assessment aligned to {competency_code} "
                f"({competency_desc[:95]}), based on {book} (p. {page}), which conclusion is best supported?"
            )
            options = [
                {"option_id": "A", "text": "Use an unvalidated numerator with general adult population as denominator"},
                {"option_id": "B", "text": f"{first_sentence[:110]}"},
                {"option_id": "C", "text": "Replace surveillance definitions with superseded regional criteria"},
                {"option_id": "D", "text": "Interpret crude rate without adjusting for population denominators or time period"},
            ]
            if len(option_letters) == 5:
                options.append({"option_id": "E", "text": "Exclude asymptomatic cases before defining incidence denominator"})
            explanation = f"[DEMO MODE] Supported by {book} ({chapter}, p. {page}): {first_sentence}."

        return {
            "insufficient_evidence": False,
            "questions": [
                {
                    "question_stem": stem,
                    "options": options,
                    "correct_option_id": "B",
                    "explanation": explanation,
                    "option_rationales": {
                        opt["option_id"]: (
                            f"Correct best answer verified against {book}, p. {page}."
                            if opt["option_id"] == "B"
                            else "Plausible distractor testing common denominator, guideline, or epidemiological misconception."
                        )
                        for opt in options
                    },
                    "competency_id": competency_code,
                    "cognitive_level": cognitive,
                    "difficulty": difficulty,
                    "question_type": q_type,
                    "source_references": [
                        {
                            "document_id": top.get("document_id"),
                            "chunk_id": top.get("chunk_id"),
                            "book_title": book,
                            "chapter": chapter,
                            "page_number": page,
                            "excerpt": snippet[:280],
                        }
                    ],
                }
            ],
        }
