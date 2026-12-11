"""Engine benchmark: planted faults vs. healthy controls, many seeds.

Every trial is synthetic and fully reproducible (seed = trial index). A *fault* trial plants one known defect into
production; a *control* trial draws production from the same distribution as the reference. We report what the engine
actually does, including misses and false alarms:

  detection      severity != "healthy" on faults
  localization   the planted cohort / feature is the engine's #1 slice, or the #1 drifted feature
  false alarms   severity != "healthy" on controls

Run:  python -m benchmarks.engine_benchmark            (prints a table, writes benchmarks/results.json)
"""
from __future__ import annotations

import json
import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

from app.datasets.generator import choice, finalize, labels, scores
from app.ml.pipeline import run_diagnostics
from app.ml.schemas import SlaThresholds

N_REF, N_PROD = 6000, 4000
SLA = SlaThresholds(min_precision=0.90, max_psi=0.20, max_null_rate=0.02)
KINDS = ("null_bug", "null_bug_mild", "numeric_shift_in_cohort", "numeric_shift_mild", "category_prior_shift", "new_category", "control")


def _frame(rng: np.random.Generator, n: int, prod: bool, kind: str):
    os_v = choice(rng, ["iOS", "Android", "Web", "Desktop"], [0.3, 0.3, 0.25, 0.15], n)
    region = choice(rng, ["NA", "EMEA", "APAC", "LATAM"], [0.4, 0.3, 0.2, 0.1], n)
    if prod and kind == "category_prior_shift":
        region = choice(rng, ["NA", "EMEA", "APAC", "LATAM"], [0.2, 0.2, 0.5, 0.1], n)
    if prod and kind == "new_category":
        os_v = np.where(rng.random(n) < 0.12, "Foldable", os_v).astype(object)
    zipc = choice(rng, [f"z{i}" for i in range(8)], [1] * 8, n).astype(object)
    amount = rng.lognormal(4.0, 1.0, n)
    age = rng.gamma(2.0, 250, n)
    mask = np.zeros(n, bool)
    if prod and kind in ("null_bug", "null_bug_mild"):
        mask = (os_v == "Android") & (rng.random(n) < (0.5 if kind == "null_bug" else 0.10))
        zipc[mask] = None
    if prod and kind in ("numeric_shift_in_cohort", "numeric_shift_mild"):
        mask = region == "APAC"
        amount = np.where(mask, amount * (2.2 if kind == "numeric_shift_in_cohort" else 1.25), amount)
    df = pd.DataFrame({"amount": amount, "account_age": age, "zip": zipc, "os": os_v, "region": region,
                       "channel": choice(rng, ["card", "wallet", "bank"], [0.6, 0.3, 0.1], n)})
    y = labels(rng, n, 0.12)
    s = scores(rng, y, pos_override={"mu": 0.62, "sd": 0.2}, neg_override={"mu": 0.35, "sd": 0.2}, mask=mask)
    return finalize(df, y, s)


EXPECT = {  # what a correct diagnosis names
    "null_bug": {"slice": ("os", "Android"), "feature": "zip"},
    "null_bug_mild": {"slice": ("os", "Android"), "feature": "zip"},
    "numeric_shift_in_cohort": {"slice": ("region", "APAC"), "feature": "amount"},
    "numeric_shift_mild": {"slice": ("region", "APAC"), "feature": "amount"},
    "category_prior_shift": {"slice": None, "feature": "region"},
    "new_category": {"slice": None, "feature": "os"},
}


@dataclass
class Trial:
    kind: str
    seed: int
    severity: str
    detected: bool
    localized: bool | None
    top_slice: str
    top_feature: str


def run_trial(kind: str, seed: int) -> Trial:
    rng = np.random.default_rng(seed)
    ref = _frame(rng, N_REF, False, kind)
    prod = _frame(np.random.default_rng(seed + 10_000), N_PROD, True, kind)
    rep = run_diagnostics(ref, prod, "Bench", "1.0", SLA)
    top_f = max(rep.feature_drift, key=lambda d: d.psi).feature
    top_s = rep.slices[0].description if rep.slices else ""
    detected = rep.severity != "healthy"
    localized = None
    if kind != "control":
        exp = EXPECT[kind]
        if exp["slice"]:  # cohort faults must name the cohort (strict); distribution faults must name the feature
            localized = bool(rep.slices) and all(str(v) in rep.slices[0].description for v in exp["slice"])
        else:
            localized = top_f == exp["feature"]
    return Trial(kind, seed, rep.severity, detected, localized, top_s, top_f)


def run(trials_per_kind: int = 25) -> dict:
    rows = [run_trial(k, s) for k in KINDS for s in range(trials_per_kind)]
    out: dict = {"trials_per_kind": trials_per_kind, "by_kind": {}, "synthetic": True}
    for k in KINDS:
        t = [r for r in rows if r.kind == k]
        d = {"n": len(t), "flagged": sum(r.detected for r in t)}
        if k != "control":
            d["localized"] = sum(bool(r.localized) for r in t)
        out["by_kind"][k] = d
    faults = [r for r in rows if r.kind != "control"]
    ctrl = [r for r in rows if r.kind == "control"]
    out["faults"] = {"n": len(faults), "detected": sum(r.detected for r in faults),
                     "localized": sum(bool(r.localized) for r in faults)}
    out["controls"] = {"n": len(ctrl), "false_alarms": sum(r.detected for r in ctrl)}
    return out


if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 25
    res = run(n)
    Path(__file__).with_name("results.json").write_text(json.dumps(res, indent=2) + "\n")
    ui_fixture = Path(__file__).resolve().parents[2] / "forge-app/static/ui/src/api/fixtures/selftest.json"
    if ui_fixture.parent.exists():  # keep the replay's recorded self-test identical to this run
        ui_fixture.write_text(json.dumps(res, indent=2) + "\n")
    f, c = res["faults"], res["controls"]
    print(f"{'kind':26}{'n':>4}{'flagged':>9}{'localized':>11}")
    for k, d in res["by_kind"].items():
        print(f"{k:26}{d['n']:>4}{d['flagged']:>9}{d.get('localized', '-'):>11}")
    print(f"\nFaults: detected {f['detected']}/{f['n']}, localized {f['localized']}/{f['n']}. "
          f"Controls: {c['false_alarms']}/{c['n']} false alarms. (synthetic; seeds 0..{n-1})")
