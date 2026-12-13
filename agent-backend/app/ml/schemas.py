"""Pydantic report schemas. Mirrored field-for-field in forge-app/src/types/diagnostics.ts."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

Severity = Literal["healthy", "warning", "critical"]
RemediationId = Literal["rollback", "patch_retrain", "monitor"]


class SlaThresholds(BaseModel):
    """Thresholds parsed from the Confluence Model Card."""

    min_precision: float = 0.90
    max_psi: float = 0.20
    max_null_rate: float = 0.02
    owner: Optional[str] = None
    previous_stable_version: Optional[str] = None


class PerformanceMetrics(BaseModel):
    precision: float
    recall: float
    f1: float
    accuracy: float
    error_rate: float
    positive_rate: float
    n: int


class FeatureDrift(BaseModel):
    feature: str
    kind: Literal["numeric", "categorical"]
    psi: float
    test_name: Literal["KS", "Chi2"]
    test_statistic: float
    p_value: float
    wasserstein: Optional[float] = None
    js_divergence: Optional[float] = None
    mean_shift: Optional[float] = None
    std_shift: Optional[float] = None
    null_rate_reference: float
    null_rate_production: float
    null_delta: float
    unseen_categories: list[str] = Field(default_factory=list)
    status: Severity
    reference_hist: list[float] = Field(default_factory=list)
    production_hist: list[float] = Field(default_factory=list)
    hist_labels: list[str] = Field(default_factory=list)


class SliceFailure(BaseModel):
    description: str
    predicates: list[str]
    traffic_pct: float
    n: int
    precision: Optional[float] = None
    recall: Optional[float] = None
    f1: Optional[float] = None
    error_rate: float
    baseline_error_rate: float
    baseline_precision: Optional[float] = None
    error_concentration: float = Field(description="Share (0-1) of total excess errors explained by this slice")
    p_value: float


class PillarScore(BaseModel):
    name: str
    weight: int
    score: float = Field(description="0-1 pillar score")
    points: float = Field(description="weight * score")
    deduction: float = Field(description="weight - points")
    detail: str


class HealthBreakdown(BaseModel):
    score: int
    pillars: list[PillarScore]


class SlaCheck(BaseModel):
    name: str
    comparator: Literal[">=", "<="]
    threshold: float
    observed: float
    passed: bool
    detail: str = ""


class RemediationOption(BaseModel):
    id: RemediationId
    title: str
    summary: str
    risk: Literal["low", "medium", "high"]
    recommended: bool = False
    subtasks: list[str] = Field(default_factory=list)
    label: Optional[str] = None


class TimelinePoint(BaseModel):
    bucket: str = Field(description="ISO start of the day/hour bucket (UTC)")
    label: str
    n: int
    precision: Optional[float] = None
    recall: Optional[float] = None
    predicted_positives: int = 0
    error_rate: float
    cohort_traffic_pct: Optional[float] = Field(default=None, description="Top failing cohort's share of this bucket's traffic (0-100)")
    cohort_error_rate: Optional[float] = None
    low_n: bool = Field(description="Too few rows for a reliable rate; the chart leaves a gap")


class Timeline(BaseModel):
    granularity: Literal["day", "hour"]
    time_column: str
    points: list[TimelinePoint]
    reference_precision: float
    reference_error_rate: float
    min_precision: float
    cohort: Optional[str] = None
    onset: Optional[str] = Field(default=None, description="First bucket of a sustained error-rate increase (3 sigma, 2 buckets in a row)")


IncidentKind = Literal["none", "data_shift_only", "performance_regression_only", "data_and_performance"]


class Confidence(BaseModel):
    """Is the observed precision drop distinguishable from sampling noise? (95% bootstrap interval, in points)"""
    verdict: Literal["confirmed", "not_confirmed", "insufficient_data"]
    reference_predicted_positives: int
    production_predicted_positives: int
    drop_ci_pp: Optional[tuple[float, float]] = None
    reference_precision_ci: Optional[tuple[float, float]] = None
    production_precision_ci: Optional[tuple[float, float]] = None
    reason: Optional[str] = None


class Receipt(BaseModel):
    """Content-addressed fingerprint of one run's inputs, thresholds and results (see app/ml/receipt.py)."""
    schema_version: int
    engine: str
    reference_sha256: str
    production_sha256: str
    thresholds: SlaThresholds
    result_sha256: str
    receipt_sha256: str


class DiagnosticReport(BaseModel):
    report_id: str
    scenario_id: Optional[str] = None
    model_name: str
    model_version: str
    generated_at: str
    n_reference: int
    n_production: int
    reference_metrics: PerformanceMetrics
    production_metrics: PerformanceMetrics
    precision_drop_pct: float
    severity: Severity
    health: HealthBreakdown
    feature_drift: list[FeatureDrift]
    slices: list[SliceFailure]
    sla: SlaThresholds
    sla_checks: list[SlaCheck]
    sla_breaches: int
    root_cause: str
    root_cause_short: str
    impacted_traffic_pct: float
    headline: str
    options: list[RemediationOption]
    markdown: str = ""
    timeline: Optional[Timeline] = None
    receipt: Optional[Receipt] = None
    confidence: Optional[Confidence] = None
    incident_kind: IncidentKind = "none"
