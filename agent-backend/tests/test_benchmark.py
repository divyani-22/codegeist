"""Guards the engine benchmark: planted faults are found and healthy controls stay quiet."""
from benchmarks.engine_benchmark import run


def test_benchmark_detects_faults_and_limits_false_alarms():
    res = run(trials_per_kind=6)
    f, c = res["faults"], res["controls"]
    assert f["detected"] / f["n"] >= 0.95
    assert f["localized"] / f["n"] >= 0.90
    assert c["false_alarms"] / c["n"] <= 0.20
    assert res["synthetic"] is True
