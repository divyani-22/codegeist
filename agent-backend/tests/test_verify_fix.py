"""Verify-the-fix: 'verified fixed' only when the after-run is comparable to the before-run and clears the SLA."""
import numpy as np
import pandas as pd

from app.ml.pipeline import run_diagnostics
from app.ml.schemas import SlaThresholds
from app.ml.verify_fix import compare_runs

SLA = SlaThresholds(min_precision=0.90, max_psi=0.20, max_null_rate=0.02)


def _frame(n, precision, seed, shift=0.0):
    rng = np.random.default_rng(seed)
    pred = (rng.random(n) < 0.3).astype(int)
    true = np.where(pred == 1, (rng.random(n) < precision).astype(int), (rng.random(n) < 0.05).astype(int))
    return pd.DataFrame({"f": rng.normal(shift, 1, n), "g": rng.choice(["a", "b"], n), "y_true": true, "y_pred": pred})


REF = _frame(6000, 0.95, 1)


def _run(prod, sla=SLA, ref=REF):
    return run_diagnostics(ref, prod, "M", "1", sla)


def test_clears_the_sla_on_the_same_baseline_is_verified_fixed():
    out = compare_runs(_run(_frame(6000, 0.70, 2)), _run(_frame(6000, 0.95, 3)))
    assert out.verdict == "verified_fixed"
    assert out.precision_after > out.precision_before


def test_better_but_still_breaching_is_improved_not_fixed():
    out = compare_runs(_run(_frame(6000, 0.60, 2)), _run(_frame(6000, 0.82, 3)))
    assert out.verdict == "improved_not_fixed"


def test_no_better_is_not_fixed():
    out = compare_runs(_run(_frame(6000, 0.70, 2)), _run(_frame(6000, 0.69, 3)))
    assert out.verdict == "not_fixed"


def test_different_reference_data_is_not_comparable_even_if_the_numbers_look_great():
    other_ref = _frame(6000, 0.99, 99)
    out = compare_runs(_run(_frame(6000, 0.70, 2)), _run(_frame(6000, 0.97, 3), ref=other_ref))
    assert out.verdict == "not_comparable"
    assert any("reference" in r for r in out.reasons)


def test_changed_thresholds_are_not_comparable():
    loose = SlaThresholds(min_precision=0.5, max_psi=0.9, max_null_rate=0.9)
    out = compare_runs(_run(_frame(6000, 0.70, 2)), _run(_frame(6000, 0.95, 3), sla=loose))
    assert out.verdict == "not_comparable"
    assert any("threshold" in r for r in out.reasons)


def test_after_run_with_too_little_data_is_inconclusive_not_fixed():
    out = compare_runs(_run(_frame(6000, 0.70, 2)), _run(_frame(40, 0.99, 3)))
    assert out.verdict == "inconclusive"


def _csv(df):
    return df.to_csv(index=False)


def test_endpoint_compares_before_and_after_on_one_reference(env):
    from tests.conftest import auth

    body = {"reference": _csv(REF), "production_before": _csv(_frame(6000, 0.70, 2)), "production_after": _csv(_frame(6000, 0.95, 3)),
            "model_name": "M", "model_version": "1"}
    assert env.client.post("/api/diagnostics/verify-fix", json=body).status_code == 401
    r = env.client.post("/api/diagnostics/verify-fix", json=body, headers=auth(env))
    assert r.status_code == 200
    j = r.json()
    assert j["verdict"] == "verified_fixed"
    assert j["precision_after"] > j["precision_before"]


def test_endpoint_rejects_bad_csv(env):
    from tests.conftest import auth

    r = env.client.post("/api/diagnostics/verify-fix", headers=auth(env),
                        json={"reference": "x", "production_before": "", "production_after": "", "model_name": "M", "model_version": "1"})
    assert r.status_code == 400


def test_endpoint_enforces_the_same_size_limit_as_the_csv_endpoint(env):
    from app.api import MAX_CSV_BYTES
    from tests.conftest import auth

    r = env.client.post("/api/diagnostics/verify-fix", headers=auth(env),
                        json={"reference": "x" * (MAX_CSV_BYTES + 1), "production_before": "a", "production_after": "a"})
    assert r.status_code == 422
