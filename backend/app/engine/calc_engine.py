"""Deterministic Python calculation verification utilities for Community Medicine.

Never relies solely on an LLM for mathematical calculations in Screening,
Epidemiology, Biostatistics, or Demography questions. Preserves denominators,
units, time periods, and plain-language interpretation.
"""
from __future__ import annotations

import math
from typing import Any


def compute_screening_2x2(tp: int, fp: int, fn: int, tn: int) -> dict[str, Any]:
    if min(tp, fp, fn, tn) < 0:
        raise ValueError("2x2 cell counts cannot be negative.")
    diseased = tp + fn
    non_diseased = fp + tn
    test_pos = tp + fp
    test_neg = fn + tn
    total = diseased + non_diseased
    if total == 0 or diseased == 0 or non_diseased == 0 or test_pos == 0 or test_neg == 0:
        raise ValueError("All row/column totals in the 2x2 table must be positive.")

    sens = round((tp / diseased) * 100.0, 2)
    spec = round((tn / non_diseased) * 100.0, 2)
    ppv = round((tp / test_pos) * 100.0, 2)
    npv = round((tn / test_neg) * 100.0, 2)
    acc = round(((tp + tn) / total) * 100.0, 2)
    prevalence = round((diseased / total) * 100.0, 2)

    return {
        "calc_type": "screening_2x2",
        "inputs": {"tp": tp, "fp": fp, "fn": fn, "tn": tn},
        "denominators": {
            "diseased": diseased,
            "non_diseased": non_diseased,
            "test_positive": test_pos,
            "test_negative": test_neg,
            "total": total,
        },
        "metrics": {
            "sensitivity_pct": sens,
            "specificity_pct": spec,
            "ppv_pct": ppv,
            "npv_pct": npv,
            "accuracy_pct": acc,
            "prevalence_pct": prevalence,
        },
        "units": "%",
        "working": (
            f"Sensitivity = {tp}/({tp}+{fn}) = {tp}/{diseased} = {sens}%; "
            f"Specificity = {tn}/({fp}+{tn}) = {tn}/{non_diseased} = {spec}%; "
            f"PPV = {tp}/({tp}+{fp}) = {tp}/{test_pos} = {ppv}%; "
            f"NPV = {tn}/({fn}+{tn}) = {tn}/{test_neg} = {npv}%."
        ),
        "interpretation": f"In a screened population of {total} (prevalence {prevalence}%), the test achieves {sens}% sensitivity and {spec}% specificity.",
    }


def compute_cohort_or_case_control(
    a: int, b: int, c: int, d: int, *, study_design: str = "cohort", period: str = "1 year"
) -> dict[str, Any]:
    """2x2 epidemiological study calculations (a=Exp+Dis+, b=Exp+Dis-, c=Exp-Dis+, d=Exp-Dis-)."""
    if min(a, b, c, d) < 0 or (a + b) == 0 or (c + d) == 0 or b == 0 or c == 0:
        raise ValueError("Cell counts must be positive for valid risk/odds ratio division.")

    if study_design.lower() == "case_control":
        odds_ratio = round((a * d) / (b * c), 2)
        return {
            "calc_type": "case_control_odds_ratio",
            "inputs": {"a": a, "b": b, "c": c, "d": d, "period": period},
            "metrics": {"odds_ratio": odds_ratio},
            "units": "ratio (unitless)",
            "working": f"Odds Ratio (OR) = (a×d)/(b×c) = ({a}×{d})/({b}×{c}) = {odds_ratio}",
            "interpretation": (
                f"Odds of exposure among cases are {odds_ratio} times the odds among controls."
                if odds_ratio > 1
                else f"Odds ratio is {odds_ratio}."
            ),
        }

    inc_exp = a / (a + b)
    inc_unexp = c / (c + d)
    rr = round(inc_exp / inc_unexp, 2)
    ar_pct = round(((inc_exp - inc_unexp) / inc_exp) * 100.0, 2) if inc_exp > 0 else 0.0
    return {
        "calc_type": "cohort_relative_risk",
        "inputs": {"a": a, "b": b, "c": c, "d": d, "period": period},
        "denominators": {"exposed_total": a + b, "unexposed_total": c + d},
        "metrics": {
            "incidence_exposed_pct": round(inc_exp * 100.0, 2),
            "incidence_unexposed_pct": round(inc_unexp * 100.0, 2),
            "relative_risk": rr,
            "attributable_risk_pct": ar_pct,
        },
        "units": f"risk over {period}",
        "working": (
            f"Incidence (exposed) = {a}/{a + b} = {round(inc_exp * 100, 2)}% over {period}; "
            f"Incidence (unexposed) = {c}/{c + d} = {round(inc_unexp * 100, 2)}%; "
            f"RR = {rr}; AR% = {ar_pct}%."
        ),
        "interpretation": f"Exposed individuals have {rr} times the risk over {period}; {ar_pct}% of disease among exposed is attributable to the exposure.",
    }


def compute_demography_indicator(
    numerator: int, denominator: int, *, indicator: str = "IMR", period: str = "1 calendar year"
) -> dict[str, Any]:
    if numerator < 0 or denominator <= 0:
        raise ValueError("Denominator must be positive and numerator non-negative.")

    ind = indicator.upper()
    if ind == "MMR":
        multiplier = 100_000
        unit = "per 100,000 live births"
    elif ind in ("IMR", "NMR", "U5MR", "CBR", "CDR"):
        multiplier = 1_000
        unit = "per 1,000 live births" if ind in ("IMR", "NMR", "U5MR") else "per 1,000 mid-year population"
    else:
        multiplier = 100
        unit = "%"

    value = round((numerator / denominator) * multiplier, 2)
    return {
        "calc_type": f"demography_{ind.lower()}",
        "inputs": {"numerator": numerator, "denominator": denominator, "multiplier": multiplier, "period": period},
        "metrics": {"value": value},
        "units": unit,
        "working": f"{ind} = ({numerator} / {denominator}) × {multiplier:,} = {value} {unit} ({period})",
        "interpretation": f"Calculated {ind} is {value} {unit} over {period}.",
    }


def compute_biostatistics_ci(mean: float, sd: float, n: int) -> dict[str, Any]:
    if n < 2 or sd < 0:
        raise ValueError("Sample size n must be >= 2 and SD non-negative.")
    se = round(sd / math.sqrt(n), 3)
    ci_low = round(mean - 1.96 * se, 2)
    ci_high = round(mean + 1.96 * se, 2)
    return {
        "calc_type": "biostatistics_mean_ci",
        "inputs": {"mean": mean, "sd": sd, "n": n},
        "metrics": {"standard_error": se, "ci_95_lower": ci_low, "ci_95_upper": ci_high},
        "units": "same units as mean",
        "working": f"SE = {sd} / sqrt({n}) = {se}; 95% CI = {mean} ± 1.96 × {se} = ({ci_low}, {ci_high})",
        "interpretation": f"We are 95% confident the true population mean lies between {ci_low} and {ci_high}.",
    }
