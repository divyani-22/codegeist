"""Evidence receipt: content-addressed fingerprints of the inputs and results of one diagnostic run.

A receipt lets a reviewer replay the analysis on the same data and confirm the result was not edited. It is a
reproducibility check, not a signature: anyone holding both datasets can rebuild it, and it says nothing about who
produced it (the audit ledger records actors).

receipt_sha256 = SHA-256 of the canonical JSON of every other field.
"""
from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from typing import Any, Optional

import pandas as pd

from .pipeline import run_diagnostics
from .schemas import DiagnosticReport, SlaThresholds

RECEIPT_SCHEMA = 1
ENGINE_VERSION = "modelaudit-engine/1"


def _canon(v: Any) -> str:
    return json.dumps(v, sort_keys=True, separators=(",", ":"), ensure_ascii=True, default=str)


def _sha(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def dataset_fingerprint(df: pd.DataFrame) -> str:
    """SHA-256 over the values; independent of column order, sensitive to any cell, row order or dtype-visible change."""
    cols = sorted(df.columns)
    body = df[cols].to_csv(index=False, float_format="%.10g", lineterminator="\n")
    return _sha(_canon(cols) + "\n" + body)


def _r(x: Optional[float]) -> Optional[float]:
    return None if x is None else round(float(x), 6)


def result_fingerprint(rep: DiagnosticReport) -> str:
    """Hash of the deterministic parts of a report (report_id, timestamps and prose are excluded)."""
    core = {
        "severity": rep.severity,
        "health": rep.health.score,
        "n": [rep.n_reference, rep.n_production],
        "ref": {k: _r(v) if isinstance(v, float) else v for k, v in rep.reference_metrics.model_dump().items()},
        "prod": {k: _r(v) if isinstance(v, float) else v for k, v in rep.production_metrics.model_dump().items()},
        "drift": sorted((d.feature, _r(d.psi), _r(d.test_statistic), _r(d.p_value), d.status) for d in rep.feature_drift),
        "slices": [(s.description, s.n, _r(s.error_rate), _r(s.error_concentration)) for s in rep.slices],
        "sla": [(c.name, _r(c.observed), c.passed) for c in rep.sla_checks],
        "incident_kind": rep.incident_kind,
        "confidence": [rep.confidence.verdict, rep.confidence.drop_ci_pp] if rep.confidence else None,
    }
    return _sha(_canon(core))


def build_receipt(ref: pd.DataFrame, prod: pd.DataFrame, rep: DiagnosticReport, sla: SlaThresholds) -> dict:
    body = {
        "schema_version": RECEIPT_SCHEMA,
        "engine": ENGINE_VERSION,
        "reference_sha256": dataset_fingerprint(ref),
        "production_sha256": dataset_fingerprint(prod),
        "thresholds": sla.model_dump(),
        "result_sha256": result_fingerprint(rep),
    }
    return {**body, "receipt_sha256": _sha(_canon(body))}


@dataclass
class Verification:
    valid: bool
    reasons: list[str] = field(default_factory=list)


def verify_receipt(
    ref: pd.DataFrame, prod: pd.DataFrame, receipt: dict, model_name: str, model_version: str, sla: SlaThresholds,
) -> Verification:
    """Re-checks the receipt's own hash, the inputs, the thresholds and finally replays the analysis."""
    reasons: list[str] = []
    body = {k: v for k, v in receipt.items() if k != "receipt_sha256"}
    if _sha(_canon(body)) != receipt.get("receipt_sha256"):
        reasons.append("receipt content does not match its own hash (receipt was edited)")
    if receipt.get("reference_sha256") != dataset_fingerprint(ref):
        reasons.append("reference data differs from the data the receipt was built on")
    if receipt.get("production_sha256") != dataset_fingerprint(prod):
        reasons.append("production data differs from the data the receipt was built on")
    if receipt.get("thresholds") != sla.model_dump():
        reasons.append("Model Card thresholds differ from those recorded in the receipt")
    if not reasons:
        replay = run_diagnostics(ref, prod, model_name, model_version, sla)
        if result_fingerprint(replay) != receipt.get("result_sha256"):
            reasons.append("replaying the analysis produced a different result")
    return Verification(valid=not reasons, reasons=reasons)
