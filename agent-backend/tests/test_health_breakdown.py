"""The health score must be exactly the sum of its listed pillars, so the breakdown never hides a deduction."""
import numpy as np
import pandas as pd

from app.datasets.scenarios import SCENARIOS, load_scenario_data
from app.ml.pipeline import run_diagnostics


def _check(rep):
    h = rep.health
    assert sum(p.weight for p in h.pillars) == 100
    assert h.score == round(sum(p.points for p in h.pillars))
    for p in h.pillars:
        assert abs(p.points + p.deduction - p.weight) < 1e-6, p.name
        assert 0.0 <= p.score <= 1.0, p.name


def test_demo_scenarios_breakdown_adds_up():
    for sc in SCENARIOS.values():
        ref, prod = load_scenario_data(sc.id)
        _check(run_diagnostics(ref, prod, sc.model_name, sc.model_version, sc.sla))


def test_extreme_inputs_still_add_up():
    rng = np.random.default_rng(0)
    def frame(n, p, shift):
        pred = (rng.random(n) < 0.3).astype(int)
        true = np.where(pred == 1, (rng.random(n) < p).astype(int), (rng.random(n) < 0.05).astype(int))
        return pd.DataFrame({"f": rng.normal(shift, 1, n), "y_true": true, "y_pred": pred})
    for p, shift in [(0.99, 0), (0.2, 5), (0.5, 0.3)]:
        _check(run_diagnostics(frame(3000, 0.95, 0), frame(3000, p, shift), "M", "1"))
