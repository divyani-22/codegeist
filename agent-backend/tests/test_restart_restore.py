"""A task waiting for a human decision must survive a backend restart (the free host sleeps and wipes its disk).
The backend keeps a copy on the Jira issue (entity property) and rebuilds the task from it on the next request."""
import json

from app.a2a.orchestrator import MAX_SNAPSHOT_BYTES, TASK_PROPERTY, Orchestrator
from app.main import create_app
from app.config import get_settings
from fastapi.testclient import TestClient
from tests.conftest import auth
from tests.test_a2a_lifecycle import TICKET, poll, rpc, start, user_msg

KEY = "ML-12"


def restart(env):
    """Simulate a restart: a brand-new orchestrator and app, nothing in memory, same Jira (fake) behind it."""
    orch = Orchestrator(env.settings, notifier=env.push, client_factory=lambda creds: env.fake if creds else None)
    app = create_app(env.settings, orch)
    app.dependency_overrides[get_settings] = lambda: env.settings
    env.orch, env.client = orch, TestClient(app)


def wait_for_decision(env):
    task = start(env)
    poll(env, task["id"], "TASK_STATE_INPUT_REQUIRED")
    return task["id"]


def test_waiting_task_is_saved_on_the_jira_issue(env):
    wait_for_decision(env)
    snap = env.fake.properties[(KEY, TASK_PROPERTY)]
    assert snap["state"] == "input-required" and snap["issue_key"] == KEY and snap["report"]["options"]
    raw = json.dumps(snap)
    assert len(raw) < MAX_SNAPSHOT_BYTES
    assert "user-token" not in raw and "push" not in snap and "push_bearer" not in snap  # no tokens ever stored


def test_chat_reply_after_restart_resumes_the_waiting_task(env):
    tid = wait_for_decision(env)
    restart(env)
    out = rpc(env, "SendMessage", {"message": user_msg(f"Proceed with Option B for {KEY}", context_id="new-ctx")})
    task = out["result"]["task"]
    assert task["id"] == tid  # same task, not a new one that fails to find a model
    done = poll(env, tid, "TASK_STATE_COMPLETED")
    assert "approved" in done["status"]["message"]["parts"][0]["text"]
    assert any(c[0] == "subtask" for c in env.fake.calls)
    assert env.fake.properties[(KEY, TASK_PROPERTY)]["state"] == "completed"


def test_reply_with_old_task_id_after_restart(env):
    tid = wait_for_decision(env)
    restart(env)
    out = rpc(env, "SendMessage", {"message": user_msg(f"Option C please, {KEY}", task_id=tid)})
    assert out["result"]["task"]["id"] == tid
    poll(env, tid, "TASK_STATE_COMPLETED")


def test_unknown_task_id_without_a_matching_saved_task_is_still_not_found(env):
    wait_for_decision(env)
    restart(env)
    out = rpc(env, "SendMessage", {"message": user_msg(f"Option C {KEY}", task_id="not-the-saved-id")})
    assert "error" in out


def test_issue_panel_after_restart_shows_the_report_and_can_approve(env):
    wait_for_decision(env)
    restart(env)
    st = env.client.get(f"/api/issues/{KEY}/state", headers=auth(env)).json()
    assert st["state"] == "input-required" and st["report"]["options"]
    assert any("Restored from the Jira issue" in a["event"] for a in st["audit"])
    r = env.client.post(f"/api/issues/{KEY}/decision", json={"decision": "monitor"}, headers=auth(env))
    assert r.status_code == 200, r.text
    env.orch.wait(st["taskId"])
    assert env.orch.for_issue(KEY).state.value == "completed"


def test_restored_task_rebuilds_artifact_and_prompt(env):
    tid = wait_for_decision(env)
    restart(env)
    t = env.orch.restore(KEY, creds=object())
    assert t.id == tid and t.artifacts[0]["parts"][0]["text"].startswith("## ModelAudit diagnostic")
    text = t.status_message["parts"][0]["text"]
    assert "Option A" in text and "Option B" in text
    assert t.status_message["metadata"]["modelaudit"]["options"]


def test_tampered_or_foreign_snapshot_is_ignored(env):
    wait_for_decision(env)
    snap = env.fake.properties[(KEY, TASK_PROPERTY)]
    env.fake.properties[("ML-99", TASK_PROPERTY)] = dict(snap)  # copy pointing at another issue
    env.fake.properties[("ML-98", TASK_PROPERTY)] = dict(snap, issue_key="ML-98", state="working")
    env.fake.properties[("ML-97", TASK_PROPERTY)] = dict(snap, issue_key="ML-97", report={"bogus": 1})
    restart(env)
    for k in ("ML-99", "ML-98", "ML-97"):
        assert env.client.get(f"/api/issues/{k}/state", headers=auth(env)).json()["state"] == "none"


def test_no_saved_task_is_looked_up_once_per_minute_not_on_every_poll(env):
    for _ in range(3):
        assert env.client.get("/api/issues/ML-55/state", headers=auth(env)).json()["state"] == "none"
    assert sum(1 for c in env.fake.calls if c == ("get_property", "ML-55")) == 1


def test_without_jira_access_nothing_breaks(env):
    restart(env)
    assert env.orch.restore(KEY, creds=None) is None
    assert env.client.get(f"/api/issues/{KEY}/state", headers={"authorization": auth(env)["authorization"]}).json()["state"] == "none"


def test_real_client_issue_property_calls():
    import httpx
    from app.atlassian.client import AtlassianClient, Credentials
    seen = []

    def handler(req: httpx.Request):
        seen.append((req.method, req.url.path, req.content))
        if req.method == "GET" and req.url.path.endswith("/ML-1/properties/modelaudit.task"):
            return httpx.Response(404, json={"errorMessages": ["not found"]})
        if req.method == "GET":
            return httpx.Response(200, json={"key": "modelaudit.task", "value": {"v": 1}})
        return httpx.Response(200)

    c = AtlassianClient(Credentials(token="t", cloud_id="cloud-1"), http=httpx.Client(transport=httpx.MockTransport(handler)))
    assert c.get_issue_property("ML-1", TASK_PROPERTY) is None
    assert c.get_issue_property("ML-2", TASK_PROPERTY) == {"v": 1}
    c.set_issue_property("ML-2", TASK_PROPERTY, {"v": 1})
    assert seen[-1][0] == "PUT" and seen[-1][1] == "/ex/jira/cloud-1/rest/api/3/issue/ML-2/properties/modelaudit.task"
    assert json.loads(seen[-1][2]) == {"v": 1}
