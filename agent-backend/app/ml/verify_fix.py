"""Verify-the-fix: compares a run made after a remediation with the run that triggered it.

"verified_fixed" requires (1) the same reference data and the same thresholds (otherwise the numbers are not
comparable), (2) enough data in the after-run to say anything, and (3) every SLA check passing in the after-run.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

from .schemas import DiagnosticReport

Verdict = Literal["verified_fixed", "improved_not_fixed", "not_fixed", "not_comparable", "inconclusive"]
MIN_IMPROVEMENT = 0.005  # absolute precision points below which a change is treated as noise-level


@dataclass
class FixComparison:
    verdict: Verdict
    precision_before: float
    precision_after: float
    breaches_before: int
    breaches_after: int
    reasons: list[str] = field(default_factory=list)


def compare_runs(before: DiagnosticReport, after: DiagnosticReport) -> FixComparison:
    base = dict(precision_before=before.production_metrics.precision, precision_after=after.production_metrics.precision,
                breaches_before=before.sla_breaches, breaches_after=after.sla_breaches)
    reasons: list[str] = []
    if not before.receipt or not after.receipt:
        reasons.append("a run has no receipt, so the baseline cannot be confirmed")
    else:
        if before.receipt.reference_sha256 != after.receipt.reference_sha256:
            reasons.append("the reference data differs between the two runs")
        if before.receipt.thresholds != after.receipt.thresholds:
            reasons.append("the Model Card thresholds differ between the two runs")
    if before.model_name != after.model_name:
        reasons.append("the runs are for different models")
    if reasons:
        return FixComparison("not_comparable", reasons=reasons, **base)
    if after.confidence and after.confidence.verdict == "insufficient_data":
        return FixComparison("inconclusive", reasons=[after.confidence.reason or "not enough data in the after-run"], **base)
    if after.sla_breaches == 0:
        return FixComparison("verified_fixed", reasons=["all SLA checks pass on the same baseline and thresholds"], **base)
    if base["precision_after"] - base["precision_before"] > MIN_IMPROVEMENT:
        return FixComparison("improved_not_fixed", reasons=[f"{after.sla_breaches} SLA check(s) still breached"], **base)
    return FixComparison("not_fixed", reasons=["precision did not improve beyond noise and the SLA is still breached"], **base)
