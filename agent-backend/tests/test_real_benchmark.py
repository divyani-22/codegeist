"""Real-data benchmark: real ULB rows, faults planted into a healthy held-out half, controls are random real splits."""
from benchmarks.real_benchmark import run


def test_real_data_faults_found_and_controls_quiet():
    res = run(trials_per_kind=4)
    assert res["synthetic"] is False
    assert res["source"].startswith("ULB")
    f, c = res["faults"], res["controls"]
    assert f["detected"] / f["n"] >= 0.9
    assert c["false_alarms"] / c["n"] <= 0.25
    assert f["localized"] <= f["detected"]


def test_rare_positive_noise_is_not_a_warning():
    """Seeds 2 and 4 were 'warning' because a handful of predicted positives moved F1; nothing had changed."""
    import pandas as pd
    from benchmarks.real_benchmark import DATA, SLA
    from app.ml.pipeline import run_diagnostics
    df = pd.read_csv(DATA)
    for seed in (2, 4):
        ref = df.sample(frac=0.5, random_state=seed)
        rep = run_diagnostics(ref.reset_index(drop=True), df.drop(ref.index).reset_index(drop=True), "m", "1", SLA)
        assert rep.confidence.verdict == "insufficient_data"
        assert rep.sla_breaches == 0 and rep.severity == "healthy", (seed, rep.severity)
        assert "too few predicted positives" in rep.headline


def test_control_false_alarm_rate_on_real_data():
    res = run(trials_per_kind=8)
    assert res["controls"]["false_alarms"] <= 1
    assert res["by_kind"]["control"]["n"] == 8


def test_real_benchmark_is_deterministic():
    assert run(trials_per_kind=1) == run(trials_per_kind=1)
