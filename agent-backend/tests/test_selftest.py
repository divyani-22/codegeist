"""Detector self-test endpoint: injects known faults, reports what the engine really caught."""
from tests.conftest import auth


def test_selftest_requires_auth(env):
    assert env.client.get("/api/selftest").status_code == 401


def test_selftest_runs_the_real_engine_and_reports_counts(env):
    r = env.client.get("/api/selftest", headers=auth(env))
    assert r.status_code == 200
    j = r.json()
    assert j["synthetic"] is True
    assert j["faults"]["n"] == 6 * j["trials_per_kind"]
    assert j["controls"]["n"] == j["trials_per_kind"]
    assert 0 <= j["faults"]["detected"] <= j["faults"]["n"]
    assert 0 <= j["controls"]["false_alarms"] <= j["controls"]["n"]
    assert j["faults"]["detected"] >= 0.9 * j["faults"]["n"]  # the detector is meant to catch these
    assert j["seconds"] >= 0


def test_selftest_trials_are_capped(env):
    j = env.client.get("/api/selftest?trials=1000", headers=auth(env)).json()
    assert j["trials_per_kind"] <= 5


def test_dockerfile_ships_the_benchmarks_package_the_endpoint_imports():
    from pathlib import Path

    assert "COPY benchmarks ./benchmarks" in (Path(__file__).resolve().parents[1] / "Dockerfile").read_text(encoding="utf-8")
