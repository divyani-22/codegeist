"""Transparent 5-pillar Model Health Score (0-100)."""
from __future__ import annotations

from typing import Optional

import numpy as np

from .schemas import FeatureDrift, HealthBreakdown, PerformanceMetrics, PillarScore

WEIGHTS = {
    "Performance": 35,
    "Drift Stability": 25,
    "Data Quality": 20,
    "Confidence Calibration": 10,
    "Class Balance": 10,
}


def _clip(x: float) -> float:
    return float(np.clip(x, 0.0, 1.0))


def _pillar(name: str, score: float, detail: str) -> PillarScore:
    w = WEIGHTS[name]
    score = _clip(score)
    return PillarScore(
        name=name, weight=w, score=round(score, 4), points=round(w * score, 2),
        deduction=round(w * (1 - score), 2), detail=detail,
    )


def score_health(
    ref: PerformanceMetrics,
    prod: PerformanceMetrics,
    drift: list[FeatureDrift],
    ece_ref: Optional[float] = None,
    ece_prod: Optional[float] = None,
) -> HealthBreakdown:
    # Performance: relative F1 drop, 20% relative drop => zero.
    rel = (ref.f1 - prod.f1) / ref.f1 if ref.f1 > 0 else 0.0
    rel_p = (ref.precision - prod.precision) / ref.precision if ref.precision > 0 else 0.0
    worst = max(rel, rel_p, 0.0)
    perf = _pillar(
        "Performance", 1 - worst / 0.20,
        f"F1 {ref.f1:.3f} → {prod.f1:.3f}, precision {ref.precision:.3f} → {prod.precision:.3f} "
        f"(worst relative drop {worst*100:.1f}%; 20% = zero credit)",
    )

    # Drift stability: severity of worst PSI + share of drifted features.
    if drift:
        max_psi = max(d.psi for d in drift)
        frac = sum(d.psi >= 0.10 for d in drift) / len(drift)
        s = 1 - (0.6 * _clip(max_psi / 1.0) + 0.4 * _clip(frac / 0.5))
        dd = f"max PSI {max_psi:.3f}; {frac*100:.0f}% of features with PSI ≥ 0.10"
    else:
        s, dd = 1.0, "no features analysed"
    drift_p = _pillar("Drift Stability", s, dd)

    # Data quality: worst null-rate increase + unseen categories.
    max_delta = max((max(d.null_delta, 0) for d in drift), default=0.0)
    unseen = sum(len(d.unseen_categories) for d in drift)
    dq = 1 - _clip(max_delta / 0.30) - min(0.2, 0.05 * unseen)
    dq_p = _pillar("Data Quality", dq, f"max null-rate increase {max_delta*100:.1f} pts; {unseen} unseen categories")

    # Calibration.
    if ece_ref is None or ece_prod is None:
        cal = _pillar("Confidence Calibration", 1.0, "no score column supplied — neutral credit")
    else:
        cal = _pillar(
            "Confidence Calibration", 1 - _clip((ece_prod - ece_ref) / 0.10),
            f"ECE {ece_ref:.3f} → {ece_prod:.3f}",
        )

    # Class balance: relative change in predicted-positive rate.
    base = max(ref.positive_rate, 1e-3)
    rel_shift = abs(prod.positive_rate - ref.positive_rate) / base
    bal = _pillar(
        "Class Balance", 1 - _clip(rel_shift / 0.5),
        f"predicted-positive rate {ref.positive_rate*100:.1f}% → {prod.positive_rate*100:.1f}%",
    )

    pillars = [perf, drift_p, dq_p, cal, bal]
    return HealthBreakdown(score=int(round(sum(p.points for p in pillars))), pillars=pillars)
