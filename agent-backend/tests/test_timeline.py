import numpy as np
import pandas as pd

from app.ml.pipeline import run_diagnostics
from app.ml.timeline import build_timeline


def _frame(n, days, bad_from=None, seed=0, start="2026-03-01"):
    rng = np.random.default_rng(seed)
    day = rng.integers(0, days, n)
    y = (rng.random(n) < 0.2).astype(int)
    pred = y.copy()
    flip = rng.random(n) < 0.02
    if bad_from is not None:
        flip |= (day >= bad_from) & (rng.random(n) < 0.25)
    pred = np.where(flip, 1 - pred, pred)
    ts = pd.Timestamp(start, tz="UTC") + pd.to_timedelta(day, unit="D") + pd.to_timedelta(rng.integers(0, 86400, n), unit="s")
    return pd.DataFrame({"x": rng.normal(size=n), "y_true": y, "y_pred": pred, "timestamp": ts.astype(str)})


def test_no_time_column_means_no_timeline():
    df = _frame(2000, 10).drop(columns="timestamp")
    rep = run_diagnostics(df, df, "M", "v1")
    assert rep.timeline is None


def test_daily_points_and_onset_found():
    ref, prod = _frame(3000, 10, seed=1), _frame(6000, 14, bad_from=8, seed=2)
    rep = run_diagnostics(ref, prod, "M", "v1")
    tl = rep.timeline
    assert tl and tl.granularity == "day" and tl.time_column == "timestamp"
    assert len(tl.points) == 14 and sum(p.n for p in tl.points) == 6000
    assert tl.onset and tl.onset.startswith("2026-03-09")  # day index 8
    first, last = tl.points[0], tl.points[-1]
    assert last.error_rate > first.error_rate * 3


def test_time_column_is_not_treated_as_a_feature():
    ref, prod = _frame(3000, 10, seed=1), _frame(3000, 10, seed=2)
    rep = run_diagnostics(ref, prod, "M", "v1")
    assert "timestamp" not in {d.feature for d in rep.feature_drift}


def test_stable_model_has_no_onset():
    ref, prod = _frame(3000, 10, seed=1), _frame(6000, 14, seed=3)
    assert run_diagnostics(ref, prod, "M", "v1").timeline.onset is None


def test_short_span_uses_hours_and_sparse_buckets_are_gaps():
    prod = _frame(1500, 1, seed=4)
    ref = _frame(1500, 1, seed=5)
    tl = build_timeline(prod, 0.02, 0.9, 0.8, None)
    assert tl.granularity == "hour"
    tiny = prod.copy()
    tiny.loc[tiny.index[:900], "timestamp"] = "2026-03-01 00:10:00+00:00"
    tl2 = build_timeline(tiny, 0.02, 0.9, 0.8, None)
    assert any(p.low_n and p.precision is None for p in tl2.points)
    assert ref is not None


def test_unparseable_time_column_is_ignored():
    prod = _frame(2000, 10, seed=6)
    prod["timestamp"] = "not a date"
    assert build_timeline(prod, 0.02, 0.9, 0.8, None) is None


def test_demo_scenarios_have_a_real_onset():
    from app.datasets.scenarios import SCENARIOS, load_scenario_data
    got = {}
    for sid, sc in SCENARIOS.items():
        ref, prod = load_scenario_data(sid)
        rep = run_diagnostics(ref, prod, sc.model_name, sc.model_version, sc.sla, sc.features, sc.slice_columns, sid)
        got[sid] = rep.timeline
    assert got["fraudshield"].onset.startswith("2026-11-30")   # release on day 7 of the window
    assert got["churnguard"].onset.startswith("2026-11-29")    # price change on day 6
    assert got["creditrank"].onset is None
    fs = got["fraudshield"]
    pre = [p.cohort_traffic_pct for p in fs.points[:7]]
    post = [p.cohort_traffic_pct for p in fs.points[7:]]
    assert max(pre) < 2 and min(post) > 5   # the failing cohort only exists after the release
    assert fs.cohort == "os_version = Android 14 & zip_code = NULL"


def test_precision_needs_enough_predicted_positives():
    # ~3 predicted positives per hour (like the real fraud data): precision must not be plotted
    rng = np.random.default_rng(9)
    n = 3000
    ts = pd.Timestamp("2026-03-01", tz="UTC") + pd.to_timedelta(rng.integers(0, 86400, n), unit="s")
    pred = (rng.random(n) < 0.002).astype(int)
    prod = pd.DataFrame({"y_true": pred, "y_pred": pred, "timestamp": ts.astype(str)})
    tl = build_timeline(prod, 0.001, 0.9, 0.8, None)
    assert all(p.precision is None for p in tl.points)
