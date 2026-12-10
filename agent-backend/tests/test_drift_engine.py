import numpy as np
import pandas as pd

from app.ml.drift_engine import (
    analyze_categorical, analyze_features, analyze_numeric, expected_calibration_error, performance_metrics,
    psi_categorical, psi_numeric,
)
from app.ml.schemas import SlaThresholds

SLA = SlaThresholds()
rng = np.random.default_rng(7)


def test_psi_identical_is_near_zero_and_shift_is_large():
    a = rng.normal(0, 1, 20000)
    assert psi_numeric(a, rng.normal(0, 1, 20000)) < 0.01
    assert psi_numeric(a, rng.normal(1.0, 1, 20000)) > 0.25


def test_psi_known_value_categorical():
    ref = pd.Series(["a"] * 50 + ["b"] * 50)
    prod = pd.Series(["a"] * 80 + ["b"] * 20)
    expected = (0.8 - 0.5) * np.log(0.8 / 0.5) + (0.2 - 0.5) * np.log(0.2 / 0.5)
    assert abs(psi_categorical(ref, prod) - expected) < 1e-9


def test_numeric_ks_wasserstein_and_means():
    ref = pd.Series(rng.normal(0, 1, 5000))
    prod = pd.Series(rng.normal(0.5, 1, 5000))
    d = analyze_numeric("x", ref, prod, SLA)
    assert d.test_name == "KS" and d.p_value < 1e-6 and d.test_statistic > 0.15
    assert 0.4 < d.wasserstein < 0.6 and 0.4 < d.mean_shift < 0.6
    assert abs(sum(d.reference_hist) - 1) < 0.01


def test_numeric_stable_feature_is_healthy():
    d = analyze_numeric("x", pd.Series(rng.normal(0, 1, 5000)), pd.Series(rng.normal(0, 1, 5000)), SLA)
    assert d.status == "healthy" and d.psi < 0.05


def test_categorical_chi2_js_unseen_and_nulls():
    ref = pd.Series(["a", "b", "c"] * 1000)
    prod = pd.Series(["a", "b", "z"] * 600 + [None] * 400)
    d = analyze_categorical("c", ref, prod, SLA)
    assert d.test_name == "Chi2" and d.p_value < 1e-6
    assert d.unseen_categories == ["z"]
    assert abs(d.null_delta - 400 / 2200) < 1e-3 and d.status == "critical"
    assert 0 < d.js_divergence <= 1


def test_null_spike_in_numeric_is_flagged_even_without_distribution_change():
    ref = pd.Series(rng.normal(0, 1, 4000))
    prod = ref.copy()
    prod.iloc[:600] = np.nan  # 15% nulls
    d = analyze_numeric("x", ref, prod, SLA)
    assert d.null_delta > 0.14 and d.status == "critical"


def test_analyze_features_sorted_by_severity():
    ref = pd.DataFrame({"a": rng.normal(0, 1, 3000), "b": rng.normal(0, 1, 3000), "c": rng.choice(["x", "y"], 3000)})
    prod = ref.copy()
    prod["a"] = prod["a"] + 2
    out = analyze_features(ref, prod, ["a", "b", "c"], SLA)
    assert out[0].feature == "a" and out[0].status == "critical"


def test_performance_metrics_and_ece():
    m = performance_metrics([1, 1, 0, 0, 1], [1, 0, 0, 1, 1])
    assert m.precision == round(2 / 3, 4) and m.recall == round(2 / 3, 4) and m.accuracy == 0.6
    perfect = expected_calibration_error(np.array([0, 1] * 500), np.array([0.0, 1.0] * 500))
    assert perfect == 0.0
    assert expected_calibration_error(np.array([0, 1] * 500), np.full(1000, 0.99)) > 0.4
