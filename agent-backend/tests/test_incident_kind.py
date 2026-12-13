"""Incident kind: is it data shift, a performance regression with stable inputs, both, or neither?"""
import numpy as np
import pandas as pd

from app.datasets.scenarios import SCENARIOS, load_scenario_data
from app.ml.pipeline import run_diagnostics
from app.ml.schemas import SlaThresholds

SLA = SlaThresholds(min_precision=0.90, max_psi=0.20, max_null_rate=0.02)


def _frame(n, precision, shift=0.0, seed=0, recall_noise=0.05):
    rng = np.random.default_rng(seed)
    pred = (rng.random(n) < 0.3).astype(int)
    true = np.where(pred == 1, (rng.random(n) < precision).astype(int), (rng.random(n) < recall_noise).astype(int))
    return pd.DataFrame({"f": rng.normal(shift, 1.0, n), "g": rng.choice(["a", "b", "c"], n), "y_true": true, "y_pred": pred})


def test_stable_inputs_and_good_precision_is_none():
    r = run_diagnostics(_frame(6000, 0.95, seed=1), _frame(6000, 0.95, seed=2), "M", "1", SLA)
    assert r.incident_kind == "none"


def test_inputs_shift_but_precision_holds_is_data_shift_only():
    r = run_diagnostics(_frame(6000, 0.95, seed=3), _frame(6000, 0.95, shift=1.5, seed=4), "M", "1", SLA)
    assert r.incident_kind == "data_shift_only"


def test_precision_falls_with_stable_inputs_is_performance_regression_only():
    r = run_diagnostics(_frame(6000, 0.95, seed=5), _frame(6000, 0.70, seed=6), "M", "1", SLA)
    assert r.incident_kind == "performance_regression_only"


def test_both_move_is_data_and_performance():
    r = run_diagnostics(_frame(6000, 0.95, seed=7), _frame(6000, 0.70, shift=1.5, seed=8), "M", "1", SLA)
    assert r.incident_kind == "data_and_performance"


def test_demo_scenarios_are_labelled_as_designed():
    got = {}
    for sc in SCENARIOS.values():
        ref, prod = load_scenario_data(sc.id)
        got[sc.id] = run_diagnostics(ref, prod, sc.model_name, sc.model_version, sc.sla).incident_kind
    assert got["fraudshield"] == "data_and_performance"
    assert got["creditrank"] == "none"
    assert got["churnguard"] in ("data_and_performance", "data_shift_only")
