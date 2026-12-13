"""An approval is only valid for the thresholds it was analysed against."""
import time

from app.ml.schemas import SlaThresholds
from tests.conftest import auth
from tests.test_a2a_lifecycle import TICKET


def _ready(env):
    h = auth(env)
    env.client.post("/api/issues/ML-12/diagnose", headers=h, json={"summary": TICKET, "description": ""})
    end = time.time() + 10
    while time.time() < end and env.client.get("/api/issues/ML-12/state", headers=h).json()["state"] != "input-required":
        time.sleep(0.05)
    return h


def test_approval_is_refused_when_model_card_thresholds_changed_after_analysis(env):
    h = _ready(env)
    env.fake.sla = SlaThresholds(min_precision=0.5, previous_stable_version="v2.3.1")  # someone edited the Model Card
    r = env.client.post("/api/issues/ML-12/decision", headers=h, json={"decision": "patch_retrain"})
    assert r.status_code == 409
    assert "thresholds changed" in r.text.lower()
    st = env.client.get("/api/issues/ML-12/state", headers=h).json()
    assert st["state"] == "input-required"           # still waiting: nothing was applied
    assert not env.fake.calls                         # no Jira/Confluence write happened
    assert any("blocked" in a["event"].lower() for a in st["audit"])


def test_rerun_after_the_change_can_then_be_approved(env):
    h = _ready(env)
    env.fake.sla = SlaThresholds(min_precision=0.5, previous_stable_version="v2.3.1")
    assert env.client.post("/api/issues/ML-12/decision", headers=h, json={"decision": "monitor"}).status_code == 409
    env.client.post("/api/issues/ML-12/diagnose", headers=h, json={"summary": TICKET, "description": ""})
    end = time.time() + 10
    while time.time() < end and env.client.get("/api/issues/ML-12/state", headers=h).json()["state"] != "input-required":
        time.sleep(0.05)
    assert env.client.post("/api/issues/ML-12/decision", headers=h, json={"decision": "monitor"}).status_code == 200


def test_unchanged_thresholds_still_approve(env):
    h = _ready(env)
    assert env.client.post("/api/issues/ML-12/decision", headers=h, json={"decision": "monitor"}).status_code == 200
