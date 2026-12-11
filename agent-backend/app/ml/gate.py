"""CI gate: may this model ship?

    python -m app.ml.gate --ref reference.csv --prod production.csv --name FraudShield --version v2.5 \\
        --min-precision 0.90 --max-psi 0.20 --max-null-rate 0.02 [--fail-on warning|critical] \\
        [--json-out gate.json] [--receipt-out receipt.json] [--summary-md summary.md]

Exit code 0 = ship, 1 = block, 2 = the inputs could not be analysed (a gate that cannot run must not pass silently).
The same deterministic engine, thresholds and evidence receipt as the Jira app; no network and no LLM involved.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Optional

import pandas as pd

from .csvio import read_csv_path
from .pipeline import run_diagnostics
from .schemas import SlaThresholds

_RANK = {"healthy": 0, "warning": 1, "critical": 2}


def _summary(decision: str, rep, fail_on: str) -> str:
    lines = [f"### ModelAudit gate: {decision.upper()}", "",
             f"**{rep.model_name} {rep.model_version}** — severity `{rep.severity}`, health {rep.health.score}/100 "
             f"(gate fails on `{fail_on}` or worse)", "", "| SLA check | Observed | Limit | Result |", "|---|---|---|---|"]
    for c in rep.sla_checks:
        lines.append(f"| {c.name} | {c.observed:.4g} | {c.comparator} {c.threshold:g} | {'pass' if c.passed else '**FAIL**'} |")
    lines += ["", f"Root cause: {rep.root_cause}", ""]
    if rep.receipt:
        lines.append(f"Evidence receipt `{rep.receipt.receipt_sha256[:16]}…` (replay it with `python -m app.ml.verify`).")
    return "\n".join(lines) + "\n"


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="Block a release when ModelAudit finds the model out of its Model Card limits.")
    ap.add_argument("--ref", required=True)
    ap.add_argument("--prod", required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--version", required=True)
    ap.add_argument("--min-precision", type=float, default=0.90)
    ap.add_argument("--max-psi", type=float, default=0.20)
    ap.add_argument("--max-null-rate", type=float, default=0.02)
    ap.add_argument("--fail-on", choices=("warning", "critical"), default="warning")
    ap.add_argument("--json-out")
    ap.add_argument("--receipt-out")
    ap.add_argument("--summary-md")
    a = ap.parse_args(argv)
    try:
        sla = SlaThresholds(min_precision=a.min_precision, max_psi=a.max_psi, max_null_rate=a.max_null_rate)
        ref, prod = read_csv_path(a.ref), read_csv_path(a.prod)
        rep = run_diagnostics(ref, prod, a.name, a.version, sla)
    except Exception as e:  # unreadable file, bad thresholds, missing columns: never a silent pass
        print(f"error: {e}", file=sys.stderr)
        return 2
    decision = "block" if _RANK[rep.severity] >= _RANK[a.fail_on] else "ship"
    receipt = rep.receipt.model_dump() if rep.receipt else {}
    if a.receipt_out:
        Path(a.receipt_out).write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    if a.json_out:
        Path(a.json_out).write_text(json.dumps({
            "decision": decision, "severity": rep.severity, "health": rep.health.score, "sla_breaches": rep.sla_breaches,
            "incident_kind": rep.incident_kind, "root_cause": rep.root_cause, "receipt_sha256": receipt.get("receipt_sha256"),
        }, indent=2) + "\n", encoding="utf-8")
    if a.summary_md:
        Path(a.summary_md).write_text(_summary(decision, rep, a.fail_on), encoding="utf-8")
    print(f"{decision.upper()}  {rep.model_name} {rep.model_version}: {rep.severity}, health {rep.health.score}/100, "
          f"{rep.sla_breaches} SLA breach(es). {rep.root_cause}")
    return 1 if decision == "block" else 0


if __name__ == "__main__":
    sys.exit(main())
