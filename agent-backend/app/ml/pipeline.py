"""End-to-end diagnostics: DataFrames in, DiagnosticReport out."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Optional

import pandas as pd

from .drift_engine import analyze_features, expected_calibration_error, performance_metrics
from .health_scorer import score_health
from .report_formatter import build_options, render_markdown, short_cause
from .uncertainty import precision_drop_confidence
from .schemas import Confidence, DiagnosticReport, Receipt, SlaCheck, SlaThresholds
from .slice_miner import mine_slices
from .timeline import TIME_COLUMNS, build_timeline

TARGET, PRED, SCORE = "y_true", "y_pred", "y_score"


def run_diagnostics(
    ref: pd.DataFrame,
    prod: pd.DataFrame,
    model_name: str,
    model_version: str,
    sla: Optional[SlaThresholds] = None,
    features: Optional[list[str]] = None,
    slice_columns: Optional[list[str]] = None,
    scenario_id: Optional[str] = None,
) -> DiagnosticReport:
    sla = sla or SlaThresholds()
    for col in (TARGET, PRED):
        if col not in ref or col not in prod:
            raise ValueError(f"both datasets need a '{col}' column (0/1)")
    reserved = {TARGET, PRED, SCORE, *TIME_COLUMNS}
    features = features or [c for c in ref.columns if c in prod.columns and c not in reserved]
    if not features:
        raise ValueError("no shared feature columns between reference and production")
    if slice_columns is None:
        slice_columns = [
            c for c in features
            if (not pd.api.types.is_numeric_dtype(ref[c]) and ref[c].nunique() <= 20)
            or (pd.api.types.is_numeric_dtype(ref[c]) and ref[c].nunique() <= 6)
        ]

    ref_m = performance_metrics(ref[TARGET], ref[PRED])
    prod_m = performance_metrics(prod[TARGET], prod[PRED])
    drift = analyze_features(ref, prod, features, sla)

    ece_ref = ece_prod = None
    if SCORE in ref and SCORE in prod:
        ece_ref = expected_calibration_error(ref[TARGET].to_numpy(), ref[SCORE].to_numpy())
        ece_prod = expected_calibration_error(prod[TARGET].to_numpy(), prod[SCORE].to_numpy())
    health = score_health(ref_m, prod_m, drift, ece_ref, ece_prod)

    null_cols = [d.feature for d in drift if d.null_delta > 0.005]
    slices = mine_slices(prod, ref_m.error_rate, ref_m.precision, slice_columns, null_cols, TARGET, PRED)

    max_psi = max((d.psi for d in drift), default=0.0)
    max_null = max((d.null_rate_production for d in drift), default=0.0)
    checks = [
        SlaCheck(name="Precision", comparator=">=", threshold=sla.min_precision, observed=prod_m.precision,
                 passed=prod_m.precision >= sla.min_precision, detail="Production precision vs Model Card minimum"),
        SlaCheck(name="Max feature PSI", comparator="<=", threshold=sla.max_psi, observed=max_psi,
                 passed=max_psi <= sla.max_psi,
                 detail=f"Highest PSI: {max(drift, key=lambda d: d.psi).feature}" if drift else ""),
        SlaCheck(name="Max null rate", comparator="<=", threshold=sla.max_null_rate, observed=max_null,
                 passed=max_null <= sla.max_null_rate,
                 detail=f"Highest null rate: {max(drift, key=lambda d: d.null_rate_production).feature}" if drift else ""),
    ]
    breaches = sum(not c.passed for c in checks)
    severity = "critical" if (breaches >= 2 or health.score < 50) else "warning" if (breaches or health.score < 80) else "healthy"
    confidence = precision_drop_confidence(ref, prod)
    # A health score below 80 with no SLA breach, no drift and no failing cohort, on too few predicted positives to
    # support any precision verdict, is sampling noise on a rare-positive model, not an incident.
    noise_only = (breaches == 0 and confidence.verdict == "insufficient_data" and not slices
                  and all(d.status == "healthy" for d in drift))
    if noise_only and severity != "healthy":
        severity = "healthy"

    drop = (ref_m.precision - prod_m.precision) / ref_m.precision * 100 if ref_m.precision else 0.0
    if slices:
        top = slices[0]
        cause = (f"{top.description} — {top.traffic_pct:.1f}% of traffic, error rate {top.error_rate*100:.1f}% vs "
                 f"{top.baseline_error_rate*100:.1f}% baseline; explains {top.error_concentration*100:.0f}% of excess errors")
        short, impacted = short_cause(slices), top.traffic_pct
    else:
        worst = [d for d in drift if d.status != "healthy"]
        if worst:
            w = worst[0]
            cause = f"Covariate shift in {w.feature} (PSI {w.psi:.3f}); no single cohort isolated"
            short, impacted = f"{w.feature} shift", 0.0
        else:
            cause, short, impacted = "No degradation detected; all monitored metrics within Model Card thresholds", "None detected", 0.0

    if severity == "healthy":
        headline = (f"{model_name} {model_version} is healthy: health {health.score}/100, precision {prod_m.precision:.3f}, "
                    f"all {len(checks)} SLA checks passed."
                    + (" Performance moved, but there are too few predicted positives to tell it from noise." if noise_only else ""))
    else:
        headline = (f"{model_name} {model_version}: health {health.score}/100, precision {ref_m.precision:.3f} → {prod_m.precision:.3f} "
                    f"({drop:.1f}% relative drop), {breaches} SLA breach{'es' if breaches != 1 else ''}. Root cause: {cause}.")

    timeline = build_timeline(prod, ref_m.error_rate, ref_m.precision, sla.min_precision, slices[0] if slices else None, TARGET, PRED)
    drifted = any(d.status != "healthy" for d in drift)
    perf_bad = not checks[0].passed  # the Precision SLA check
    incident_kind = ("data_and_performance" if drifted and perf_bad else "data_shift_only" if drifted
                     else "performance_regression_only" if perf_bad else "none")
    options = build_options(model_name, model_version, sla, health, slices, breaches)
    report = DiagnosticReport(
        report_id=uuid.uuid4().hex[:12], scenario_id=scenario_id, model_name=model_name, model_version=model_version,
        generated_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        n_reference=len(ref), n_production=len(prod), reference_metrics=ref_m, production_metrics=prod_m,
        precision_drop_pct=round(drop, 2), severity=severity, health=health, feature_drift=drift, slices=slices,
        sla=sla, sla_checks=checks, sla_breaches=breaches, root_cause=cause, root_cause_short=short,
        impacted_traffic_pct=round(impacted, 2), headline=headline, options=options,
        timeline=timeline, confidence=confidence, incident_kind=incident_kind,
        markdown=render_markdown(model_name, model_version, headline, ref_m, prod_m, health, checks, drift, slices, options),
    )
    from .receipt import build_receipt  # local import: receipt.py replays run_diagnostics
    report.receipt = Receipt(**build_receipt(ref, prod, report, sla))
    return report
