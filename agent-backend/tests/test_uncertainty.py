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


def test_pipeline_attaches_confidence_and_it_does_not_change_the_severity():
    ref, prod = _frame(6000, 0.95, seed=9), _frame(6000, 0.70, seed=10)
    rep = run_diagnostics(ref, prod, "M", "1")
    assert rep.confidence is not None and rep.confidence.verdict == "confirmed"
    assert rep.severity in ("warning", "critical")


def test_each_side_gets_its_own_precision_interval_that_contains_the_point_estimate():
    ref, prod = _frame(8000, 0.95, seed=11), _frame(8000, 0.80, seed=12)
    c = precision_drop_confidence(ref, prod)
    for ci, df in ((c.reference_precision_ci, ref), (c.production_precision_ci, prod)):
        pp = df[df.y_pred == 1]
        point = pp.y_true.mean()
        assert ci is not None and ci[0] <= point <= ci[1]
        assert 0 < ci[1] - ci[0] < 0.05


def test_smaller_samples_give_wider_intervals():
    wide = precision_drop_confidence(_frame(400, 0.9, seed=13), _frame(400, 0.9, seed=14)).production_precision_ci
    narrow = precision_drop_confidence(_frame(20000, 0.9, seed=13), _frame(20000, 0.9, seed=14)).production_precision_ci
    assert (wide[1] - wide[0]) > 3 * (narrow[1] - narrow[0])


def test_no_interval_when_data_is_insufficient():
    c = precision_drop_confidence(_frame(60, 0.9, seed=15), _frame(60, 0.9, seed=16))
    assert c.verdict == "insufficient_data" and c.production_precision_ci is None and c.reference_precision_ci is None
