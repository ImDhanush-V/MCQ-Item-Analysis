# 17 — Rules Engine & Deterministic Calculation Verification

## 6-Tier Rule Priority Hierarchy (`backend/app/engine/rules_engine.py`)
1. `global_mandatory` (e.g., `MCQ-001` Single Best Answer, `MCQ-003` Source Grounding, `CM-002` Calculation Correctness)
2. `medical_mcq` (e.g., `MCQ-002` No "All/None of the above", `CM-001` Prefer active Indian government guidance)
3. `curriculum` (e.g., `NMC-001` Separate Knowledge vs practical Skills/Communication)
4. `institution` (e.g., `INST-001` Complete explanations & option rationales)
5. `faculty`
6. `additional_prompt`

A lower-priority user preference can never override a higher-priority mandatory rule.

## Deterministic Community Medicine Calculations (`backend/app/engine/calc_engine.py`)
Language models often make arithmetic slips. For **Calculation-based** and **Data interpretation** MCQs, Python computes and verifies every metric independently:
- **Screening 2×2** (`compute_screening_2x2`): Sensitivity, Specificity, PPV, NPV, Accuracy with explicit denominators.
- **Cohort & Case-Control** (`compute_cohort_or_case_control`): Relative Risk, Attributable Risk %, Odds Ratio ($ad/bc$).
- **Demography** (`compute_demography_indicator`): IMR (per 1,000 live births), MMR (per 100,000 live births), CBR, CDR.
- **Biostatistics** (`compute_biostatistics_ci`): Standard Error ($\text{SD}/\sqrt{n}$) and 95% Confidence Interval.

Then `validation_service.py` check `CALC-001` verifies that the generated answer and explanation contain the Python-verified numerical value!
