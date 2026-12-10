import numpy as np
import pandas as pd

from app.datasets.scenarios import SCENARIOS, load_scenario_data
from app.ml.pipeline import run_diagnostics
from app.ml.slice_miner import mine_slices


def _frame(n=8000, seed=1, bug=True):
    r = np.random.default_rng(seed)
    df = pd.DataFrame({
        "os": r.choice(["ios", "android14", "android13"], n),
        "region": r.choice(["na", "eu"], n),
        "zip": r.choice(["1", "2", "3"], n).astype(object),
    })
    y = (r.random(n) < 0.2).astype(int)
    pred = y.copy()
    flip = r.random(n) < 0.01
    if bug:
        cohort = (df.os == "android14") & (r.random(n) < 0.5)
        df.loc[cohort, "zip"] = None
        flip |= cohort.to_numpy() & (r.random(n) < 0.35)
    pred[flip] = 1 - pred[flip]
    df["y_true"], df["y_pred"] = y, pred
    return df


def test_finds_planted_cohort_with_high_error_concentration():
    df = _frame()
    out = mine_slices(df, 0.01, 0.95, ["os", "region"], ["zip"])
    assert out, "expected at least one failing slice"
    top = out[0]
    assert set(top.predicates) == {"os = android14", "zip = NULL"}
    assert 14 < top.traffic_pct < 19
    assert top.error_concentration > 0.8
    assert top.error_rate > 0.25 > top.baseline_error_rate


def test_confounded_overlaps_are_explained_away():
    out = mine_slices(_frame(), 0.01, 0.95, ["os", "region"], ["zip"])
    assert all("region" not in s.description for s in out)
    assert sum(s.error_concentration for s in out) <= 1.05


def test_clean_data_yields_no_slices():
    assert mine_slices(_frame(bug=False), 0.01, 0.95, ["os", "region"], ["zip"]) == []


def test_fraudshield_scenario_end_to_end():
    sc = SCENARIOS["fraudshield"]
    ref, prod = load_scenario_data("fraudshield")
    rep = run_diagnostics(ref, prod, sc.model_name, sc.model_version, sc.sla, sc.features, sc.slice_columns, sc.id)
    assert rep.severity == "critical" and rep.sla_breaches == 3
    assert rep.slices[0].description == "os_version = Android 14 & zip_code = NULL"
    assert 13 < rep.impacted_traffic_pct < 15.5 and rep.slices[0].error_concentration > 0.8
    assert 8 < rep.precision_drop_pct < 10.5
    assert [o.id for o in rep.options if o.recommended] == ["patch_retrain"]
    assert sum(p.weight for p in rep.health.pillars) == 100
    assert abs(sum(p.points for p in rep.health.pillars) - rep.health.score) <= 0.6
    assert rep.root_cause_short == "Android 14 · zip_code null"


def test_churn_moderate_and_credit_healthy():
    out = {}
    for k in ("churnguard", "creditrank"):
        sc = SCENARIOS[k]
        ref, prod = load_scenario_data(k)
        out[k] = run_diagnostics(ref, prod, sc.model_name, sc.model_version, sc.sla, sc.features, sc.slice_columns, k)
    assert out["churnguard"].severity == "warning" and out["churnguard"].slices[0].description == "region = APAC"
    c = out["creditrank"]
    assert c.severity == "healthy" and c.sla_breaches == 0 and c.slices == [] and c.health.score >= 90
    assert [o.id for o in c.options if o.recommended] == ["monitor"]


def test_scenarios_are_reproducible():
    from app.datasets.scenarios import _fraud
    a, b = _fraud(True, 500, 42), _fraud(True, 500, 42)
    pd.testing.assert_frame_equal(a, b)
