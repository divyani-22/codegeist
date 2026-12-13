"""Issue property + Confluence byline badge: one small, queryable summary per analysed incident."""
import time
from pathlib import Path

import yaml

from app.atlassian.client import AtlassianError
from app.ml.badge import INDEXED, PROPERTY_KEY, build_property
from app.datasets.scenarios import SCENARIOS, load_scenario_data
from app.ml.pipeline import run_diagnostics
from tests.conftest import auth
from tests.test_a2a_lifecycle import TICKET

ROOT = Path(__file__).resolve().parents[2]


def _report(sid="fraudshield"):
    sc = SCENARIOS[sid]
    ref, prod = load_scenario_data(sid)
    return run_diagnostics(ref, prod, sc.model_name, sc.model_version, sc.sla, sc.features, sc.slice_columns, sid)


def _wait(env, key, state):
    h = auth(env)
    end = time.time() + 10
    while time.time() < end and env.client.get(f"/api/issues/{key}/state", headers=h).json()["state"] != state:
        time.sleep(0.05)
    return h


def test_property_is_flat_typed_and_small():
    rep = _report()
    p = build_property(rep.model_dump(), "input-required", None)
    assert p["severity"] == rep.severity and p["healthScore"] == rep.health.score
    assert p["slaBreaches"] == rep.sla_breaches and p["model"].startswith("FraudShield")
    assert p["state"] == "input-required" and p["decision"] == ""
    assert all(not isinstance(v, (dict, list)) for v in p.values())
    assert len(str(p)) < 2000 and len(p["topCause"]) <= 140
    assert p["incidentKind"] == rep.incident_kind


def test_manifest_indexes_exactly_what_the_builder_emits():
    m = yaml.safe_load((ROOT / "forge-app/manifest.yml").read_text(encoding="utf-8"))
    mods = m["modules"]["jira:entityProperty"]
    assert len(mods) == 1 and mods[0]["propertyKey"] == PROPERTY_KEY and mods[0]["entityType"] == "issue"
    declared = {v["path"]: v for v in mods[0]["values"]}
    assert set(declared) == set(INDEXED)
    p = build_property(_report().model_dump(), "completed", "monitor")
    for path, typ in INDEXED.items():
        assert declared[path]["type"] == typ
        assert isinstance(p[path], (int, float) if typ == "number" else str), path
    aliases = [v["searchAlias"] for v in mods[0]["values"]]
    assert len(set(aliases)) == len(aliases) and all(a.startswith("modelAudit") for a in aliases)


def test_property_written_after_diagnosis_and_after_approval(env):
    h = auth(env)
    env.client.post("/api/issues/ML-12/diagnose", headers=h, json={"summary": TICKET, "description": ""})
    _wait(env, "ML-12", "input-required")
    key, name, val = env.fake.props[-1]
    assert (key, name) == ("ML-12", PROPERTY_KEY) and val["state"] == "input-required" and val["decision"] == ""
    assert env.client.post("/api/issues/ML-12/decision", headers=h, json={"decision": "monitor"}).status_code == 200
    _wait(env, "ML-12", "completed")
    assert env.fake.props[-1][2]["state"] == "completed" and env.fake.props[-1][2]["decision"] == "monitor"


def test_property_failure_never_fails_the_task(env):
    def boom(*a): raise AtlassianError("403")
    env.fake.set_issue_property = boom
    h = auth(env)
    env.client.post("/api/issues/ML-13/diagnose", headers=h, json={"summary": TICKET, "description": ""})
    _wait(env, "ML-13", "input-required")
    st = env.client.get("/api/issues/ML-13/state", headers=h).json()
    assert st["state"] == "input-required"
    assert any("issue property" in a["event"].lower() for a in st["audit"])


def test_badge_endpoint_returns_latest_for_a_model_and_needs_auth(env):
    assert env.client.get("/api/models/FraudShield/badge").status_code in (401, 403)
    h = auth(env)
    assert env.client.get("/api/models/FraudShield/badge", headers=h).json() == {"found": False}
    env.client.post("/api/issues/ML-14/diagnose", headers=h, json={"summary": TICKET, "description": ""})
    _wait(env, "ML-14", "input-required")
    b = env.client.get("/api/models/fraudshield/badge", headers=h).json()
    assert b["found"] is True and b["property"]["model"].startswith("FraudShield") and b["issueKey"] == "ML-14"
    assert env.client.get("/api/models/ChurnGuard/badge", headers=h).json() == {"found": False}


def test_models_list_has_one_latest_entry_per_model_and_needs_auth(env):
    assert env.client.get("/api/models").status_code in (401, 403)
    h = auth(env)
    assert env.client.get("/api/models", headers=h).json() == {"models": []}
    for key in ("ML-20", "ML-21"):
        env.client.post(f"/api/issues/{key}/diagnose", headers=h, json={"summary": TICKET, "description": ""})
        _wait(env, key, "input-required")
    models = env.client.get("/api/models", headers=h).json()["models"]
    assert len(models) == 1, "two incidents on one model must collapse to the latest"
    assert models[0]["issueKey"] == "ML-21" and models[0]["property"]["model"].startswith("FraudShield")
