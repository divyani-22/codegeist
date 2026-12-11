"""Bootstrap confidence interval on the precision drop, with an explicit 'insufficient data' state."""
import numpy as np
import pandas as pd

from app.ml.pipeline import run_diagnostics
from app.ml.uncertainty import MIN_PREDICTED_POSITIVES, precision_drop_confidence


def _frame(n, precision, rate=0.3, seed=0):
    """n rows; ~rate of rows predicted positive; given precision among predicted positives."""
    rng = np.random.default_rng(seed)
    pred = (rng.random(n) < rate).astype(int)
    true = np.where(pred == 1, (rng.random(n) < precision).astype(int), (rng.random(n) < 0.05).astype(int))
    return pd.DataFrame({"f": rng.normal(size=n), "y_true": true, "y_pred": pred})


def test_large_real_drop_is_confirmed_and_interval_excludes_zero():
    c = precision_drop_confidence(_frame(8000, 0.95, seed=1), _frame(8000, 0.80, seed=2))
    assert c.verdict == "confirmed"
    assert c.drop_ci_pp[0] > 0
    assert 11 < (c.drop_ci_pp[0] + c.drop_ci_pp[1]) / 2 < 19  # true drop is 15 points


def test_no_change_is_not_flagged_as_confirmed():
    c = precision_drop_confidence(_frame(8000, 0.90, seed=3), _frame(8000, 0.90, seed=4))
    assert c.verdict == "not_confirmed"
    assert c.drop_ci_pp[0] <= 0 <= c.drop_ci_pp[1]


def test_small_samples_report_insufficient_data_not_a_verdict():
    c = precision_drop_confidence(_frame(60, 0.95, seed=5), _frame(60, 0.5, seed=6))
    assert c.verdict == "insufficient_data"
    assert c.reason and str(MIN_PREDICTED_POSITIVES) in c.reason


def test_deterministic_for_same_input():
    a, b = _frame(3000, 0.9, seed=7), _frame(3000, 0.85, seed=8)
    assert precision_drop_confidence(a, b) == precision_drop_confidence(a, b)


def test_pipeline_attaches_confidence_and_it_does_not_change_the_severity():
    ref, prod = _frame(6000, 0.95, seed=9), _frame(6000, 0.70, seed=10)
    rep = run_diagnostics(ref, prod, "M", "1")
    assert rep.confidence is not None and rep.confidence.verdict == "confirmed"
    assert rep.severity in ("warning", "critical")
