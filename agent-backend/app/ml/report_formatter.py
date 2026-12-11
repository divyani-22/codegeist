"""Remediation options and Atlassian-ready Markdown artifact."""
from __future__ import annotations

from .schemas import (
    FeatureDrift, HealthBreakdown, PerformanceMetrics, RemediationOption, SlaCheck, SlaThresholds, SliceFailure,
)


def short_cause(slices: list[SliceFailure]) -> str:
    if not slices:
        return "No failing cohort"
    parts = []
    for p in slices[0].predicates:
        col, val = [x.strip() for x in p.split("=", 1)]
        parts.append(f"{col} null" if val == "NULL" else val)
    return " · ".join(parts)


def _guard_title(top: SliceFailure) -> str:
    nulls = [p.split("=")[0].strip() for p in top.predicates if p.split("=", 1)[1].strip() == "NULL"]
    others = [p.split("=", 1)[1].strip() for p in top.predicates if p.split("=", 1)[1].strip() != "NULL"]
    if nulls:
        return f"Add client schema guard for {' '.join(others) or 'affected clients'} missing {', '.join(nulls)}"
    return f"Add input validation for cohort {top.description}"


def build_options(
    model: str, version: str, sla: SlaThresholds, health: HealthBreakdown, slices: list[SliceFailure], breaches: int
) -> list[RemediationOption]:
    prev = sla.previous_stable_version or "previous stable version"
    top = slices[0] if slices else None
    if breaches == 0:
        rec = "monitor"
    elif health.score < 40:
        rec = "rollback"
    else:
        rec = "patch_retrain"
    patch_tasks = [
        _guard_title(top) if top else f"Investigate drifted inputs for {model} {version}",
        f"Retrain {model} on cleaned {'cohort data' if top else 'recent data'}",
    ]
    return [
        RemediationOption(
            id="rollback", title=f"{'Precautionary' if breaches == 0 else 'Emergency'} rollback to {prev}",
            summary=(f"Revert {model} {version} → {prev}. No SLA breach was found, so this is precautionary and discards any {version} improvements."
                     if breaches == 0 else
                     f"Revert {model} {version} → {prev} immediately. Fastest containment; discards any {version} improvements."),
            risk="medium", recommended=rec == "rollback",
            subtasks=[f"Rollback {model} {version} → {prev}"], label="ml-rollback-approved",
        ),
        RemediationOption(
            id="patch_retrain", title="Schema patch and cohort retrain",
            summary=("Keep serving, fix the upstream input defect for the failing cohort, then retrain on cleaned data. "
                     + (f"Targets {top.traffic_pct:.1f}% of traffic that explains {top.error_concentration*100:.0f}% of excess errors."
                        if top else "No single cohort isolated; focus on drifted inputs.")),
            risk="low", recommended=rec == "patch_retrain", subtasks=patch_tasks, label="ml-remediation-planned",
        ),
        RemediationOption(
            id="monitor", title="Accept and monitor",
            summary="Keep the deployment live, record the rationale on the issue and log an SLA exception in the Model Card.",
            risk="high" if breaches else "low", recommended=rec == "monitor", subtasks=[], label="ml-monitor-accepted",
        ),
    ]


def _pct(x: float) -> str:
    return f"{x*100:.1f}%"


def render_markdown(
    model: str, version: str, headline: str, ref: PerformanceMetrics, prod: PerformanceMetrics, health: HealthBreakdown,
    checks: list[SlaCheck], drift: list[FeatureDrift], slices: list[SliceFailure], options: list[RemediationOption],
) -> str:
    L = [f"## ModelAudit diagnostic — {model} {version}", "", f"**{headline}**", "",
         f"### Model Health Score: {health.score}/100", "", "| Pillar | Weight | Score | Deduction | Detail |", "|---|---|---|---|---|"]
    for p in health.pillars:
        L.append(f"| {p.name} | {p.weight}% | {p.points:.1f} | -{p.deduction:.1f} | {p.detail} |")
    L += ["", "### Confluence SLA check", "", "| Check | Threshold | Observed | Result |", "|---|---|---|---|"]
    for c in checks:
        L.append(f"| {c.name} | {c.comparator} {c.threshold:g} | {c.observed:.4g} | {'Pass' if c.passed else '**Breached**'} |")
    L += ["", f"Precision: reference {ref.precision:.3f} → production {prod.precision:.3f}; recall {ref.recall:.3f} → {prod.recall:.3f}.", ""]
    if slices:
        L += ["### Failing cohorts", "", "| Slice | Traffic | Precision | Error rate (baseline) | Explains |", "|---|---|---|---|---|"]
        for s in slices:
            prec = f"{s.precision:.2f}" if s.precision is not None else "n/a"
            L.append(f"| `{s.description}` | {s.traffic_pct:.1f}% | {prec} | {_pct(s.error_rate)} ({_pct(s.baseline_error_rate)}) | {s.error_concentration*100:.0f}% |")
        L.append("")
    top = [d for d in drift if d.status != "healthy"][:5]
    if top:
        L += ["### Drifted features", "", "| Feature | PSI | Test p-value | Null Δ | Status |", "|---|---|---|---|---|"]
        for d in top:
            L.append(f"| {d.feature} | {d.psi:.3f} | {d.test_name} p={d.p_value:.2g} | {d.null_delta*100:+.1f} pts | {d.status.upper()} |")
        L.append("")
    L += ["### Remediation options", ""]
    for o in options:
        L.append(f"- **{o.title}** (`{o.id}`){' — recommended' if o.recommended else ''}: {o.summary}")
    return "\n".join(L)
