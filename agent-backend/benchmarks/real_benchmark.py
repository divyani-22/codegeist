"""Second benchmark: real rows, planted faults.

Reference and production are both drawn from the real ULB reference window (datasets/real/ulb_creditcard), so a
healthy control is a genuine random split of real traffic, not a generator. A fault trial plants one known defect
into the production half only. Faults are still artificial, and only the data are real; the result says nothing
about real incidents. Run:  python -m benchmarks.real_benchmark   (writes benchmarks/real_results.json)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from app.ml.csvio import read_csv_path
from app.ml.pipeline import run_diagnostics
from app.ml.schemas import SlaThresholds

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "datasets" / "real" / "ulb_creditcard" / "reference.csv"
SLA = SlaThresholds(min_precision=0.80, max_psi=0.20, max_null_rate=0.02)
KINDS = ("null_bug", "cohort_shift", "control")
COHORT = {"null_bug": "100-500", "cohort_shift": "<10"}
FEATURE = {"null_bug": "V14", "cohort_shift": "V4"}


def _plant(prod: pd.DataFrame, kind: str, rng: np.random.Generator) -> pd.DataFrame:
    prod = prod.copy()
    if kind == "control":
        return prod
    mask = (prod["amount_band"] == COHORT[kind]).to_numpy()
    col = FEATURE[kind]
    if kind == "null_bug":
        prod.loc[mask & (rng.random(len(prod)) < 0.5), col] = np.nan
    else:
        prod.loc[mask, col] = prod.loc[mask, col] + 1.5 * prod[col].std()
    return prod


def run_trial(df: pd.DataFrame, kind: str, seed: int) -> dict:
    rng = np.random.default_rng(seed)
    ref = df.sample(frac=0.5, random_state=seed)
    prod = _plant(df.drop(ref.index), kind, rng)
    rep = run_diagnostics(ref.reset_index(drop=True), prod.reset_index(drop=True), "RealBench", "1.0", SLA)
    out = {"detected": rep.severity != "healthy", "localized": None}
    if kind != "control":
        # Planted faults leave predictions alone, so the engine can only see them as drift in the planted feature.
        # Nulls are reported by the null-rate SLA check (which names the column); shifts by the top-PSI feature.
        if kind == "null_bug":
            out["localized"] = any(c.name == "Max null rate" and not c.passed and FEATURE[kind] in c.detail for c in rep.sla_checks)
        else:
            out["localized"] = max(rep.feature_drift, key=lambda d: d.psi).feature == FEATURE[kind]
    return out


def run(trials_per_kind: int = 20) -> dict:
    df = read_csv_path(str(DATA))
    rows = {k: [run_trial(df, k, s) for s in range(trials_per_kind)] for k in KINDS}
    by_kind = {}
    for k, t in rows.items():
        d = {"n": len(t), "flagged": sum(r["detected"] for r in t)}
        if k != "control":
            d["localized"] = sum(bool(r["localized"]) for r in t)
        by_kind[k] = d
    faults = [r for k in KINDS if k != "control" for r in rows[k]]
    ctrl = rows["control"]
    return {"source": "ULB credit-card fraud, reference window (real rows, planted faults)", "synthetic": False,
            "trials_per_kind": trials_per_kind, "by_kind": by_kind,
            "faults": {"n": len(faults), "detected": sum(r["detected"] for r in faults),
                       "localized": sum(bool(r["localized"]) for r in faults)},
            "controls": {"n": len(ctrl), "false_alarms": sum(r["detected"] for r in ctrl)}}


if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 20
    res = run(n)
    Path(__file__).with_name("real_results.json").write_text(json.dumps(res, indent=2) + "\n")
    print(json.dumps(res, indent=2))
