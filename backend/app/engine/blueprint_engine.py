from __future__ import annotations

from dataclasses import dataclass


@dataclass
class BlueprintCheckResult:
    valid: bool
    errors: list[str]
    cognitive_counts: dict[str, int]
    difficulty_counts: dict[str, int]
    competency_counts: dict[str, int]


def validate_blueprint(
    total_questions: int,
    cognitive_pct: dict[str, int],
    difficulty_pct: dict[str, int],
    competency_weights: dict[str, int],
) -> BlueprintCheckResult:
    """Verify percentages equal 100% and competency weights sum to total_questions."""
    errors: list[str] = []
    if total_questions < 1 or total_questions > 200:
        errors.append("Total questions must be between 1 and 200.")

    cog_sum = sum(cognitive_pct.values())
    if cog_sum != 100:
        errors.append(f"Cognitive level percentages must sum to 100% (got {cog_sum}%).")

    diff_sum = sum(difficulty_pct.values())
    if diff_sum != 100:
        errors.append(f"Difficulty percentages must sum to 100% (got {diff_sum}%).")

    comp_sum = sum(competency_weights.values())
    if comp_sum != total_questions:
        errors.append(
            f"Competency question counts must sum to total questions ({total_questions}, got {comp_sum})."
        )

    def _allocate(pcts: dict[str, int]) -> dict[str, int]:
        raw = {k: (v / 100.0) * total_questions for k, v in pcts.items()}
        floored = {k: int(val) for k, val in raw.items()}
        remainder = total_questions - sum(floored.values())
        for k, _ in sorted(raw.items(), key=lambda kv: kv[1] - int(kv[1]), reverse=True):
            if remainder <= 0:
                break
            floored[k] += 1
            remainder -= 1
        return floored

    return BlueprintCheckResult(
        valid=len(errors) == 0,
        errors=errors,
        cognitive_counts=_allocate(cognitive_pct) if cog_sum == 100 else {},
        difficulty_counts=_allocate(difficulty_pct) if diff_sum == 100 else {},
        competency_counts=competency_weights,
    )
