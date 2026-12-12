import json
import time

import httpx

from app.a2a.push_notifier import PushNotifier, validate_push_url
from app.atlassian.modelcard import parse_model_card
from app.a2a.remediation import parse_decision
from tests.conftest import auth

TICKET = "ML-12: [ML-ALERT] FraudShield v2.4 precision dropped 9.2% post-release"


def rpc(env, method, params, rid="r1", **hdr):
    r = env.client.post("/a2a/json-rpc", json={"jsonrpc": "2.0", "id": rid, "method": method, "params": params},
                        headers=auth(env, **hdr))
    assert r.status_code == 200, r.text
    return r.json()


def user_msg(text, task_id=None, context_id="ctx-1", data=None):
    parts = [{"text": text}] + ([{"data": data}] if data else [])
    m = {"messageId": "m-" + str(time.time()), "role": "ROLE_USER", "contextId": context_id, "parts": parts}
    if task_id:
        m["taskId"] = task_id
    return m


def start(env, text=TICKET, **kw):
    out = rpc(env, "SendMessage", {"message": user_msg(text, **kw)})
    return out["result"]["task"]


def poll(env, tid, want, timeout=10):
    end = time.time() + timeout
    while time.time() < end:
        t = rpc(env, "GetTask", {"id": tid})["result"]
        if t["status"]["state"] == want:
            return t
        time.sleep(0.05)
    raise AssertionError(f"never reached {want}; last={t['status']['state']}")


def test_agent_card_declares_push_and_a2a_1_0(env):
    card = env.client.get("/.well-known/agent-card.json").json()
    assert card["capabilities"]["pushNotifications"] is False
    assert card["supportedInterfaces"][0]["protocolVersion"] == "1.0"
    assert card["supportedInterfaces"][0]["url"] == "https://agent.example.com/a2a/json-rpc"


def test_full_lifecycle_working_input_required_completed(env):
    task = start(env)
    # Jira requires an initial `working` task before any pause.
    assert task["status"]["state"] == "TASK_STATE_WORKING"
    assert task["status"]["message"]["role"] == "ROLE_AGENT"

    t = poll(env, task["id"], "TASK_STATE_INPUT_REQUIRED")
    text = t["status"]["message"]["parts"][0]["text"]
    assert "Option A" in text and "Option B" in text and "Option C" in text and "recommended" in text
    assert t["artifacts"][0]["parts"][0]["text"].startswith("## ModelAudit diagnostic")
    assert "Android 14" in t["artifacts"][0]["parts"][0]["text"]
    # Model card resolved from Confluence and issue read from Jira
    audit = env.orch.get(task["id"]).audit
    assert any("Confluence" in a["event"] for a in audit)

    done = rpc(env, "SendMessage", {"message": user_msg("Proceed with Option B", task_id=task["id"])})["result"]["task"]
    assert done["id"] == task["id"] and done["status"]["state"] == "TASK_STATE_WORKING"
    final = poll(env, task["id"], "TASK_STATE_COMPLETED")
    assert "approved by Dana Engineer" in final["status"]["message"]["parts"][0]["text"]

    kinds = [c[0] for c in env.fake.calls]
    assert kinds.count("subtask") == 2
    subtasks = [c[1] for c in env.fake.calls if c[0] == "subtask"]
    assert "Add client schema guard for Android 14 missing zip_code" in subtasks
    assert "Retrain FraudShield on cleaned cohort data" in subtasks
    assert ("labels", ("ml-remediation-planned",)) in env.fake.calls
    assert "attach" in kinds
    changelog = next(c for c in env.fake.calls if c[0] == "changelog")
    assert changelog[1] == "4242" and "Remediation planned" in changelog[2] and "Dana Engineer" in changelog[2]


def test_rollback_creates_high_priority_subtask(env):
    task = start(env)
    poll(env, task["id"], "TASK_STATE_INPUT_REQUIRED")
    rpc(env, "SendMessage", {"message": user_msg("rollback please", task_id=task["id"])})
    poll(env, task["id"], "TASK_STATE_COMPLETED")
    assert ("subtask", "Rollback FraudShield v2.4 → v2.3.1", True) in env.fake.calls
    assert ("labels", ("ml-rollback-approved",)) in env.fake.calls


def test_follow_up_by_context_id_without_task_id(env):
    task = start(env, context_id="ctx-chat")
    poll(env, task["id"], "TASK_STATE_INPUT_REQUIRED")
    out = rpc(env, "SendMessage", {"message": user_msg("Option C", context_id="ctx-chat")})["result"]["task"]
    assert out["id"] == task["id"]
    poll(env, task["id"], "TASK_STATE_COMPLETED")
    assert ("labels", ("ml-monitor-accepted",)) in env.fake.calls
    assert any(c[0] == "comment" for c in env.fake.calls)


def test_decision_reply_with_no_ids_resumes_the_waiting_task(env):
    task = start(env)
    poll(env, task["id"], "TASK_STATE_INPUT_REQUIRED")
    # Jira sends the reply as a fresh message: no taskId, a different contextId, no model name in the text.
    out = rpc(env, "SendMessage", {"message": user_msg("Proceed with Option B for ML-12", context_id="brand-new-ctx")})
    assert out["result"]["task"]["id"] == task["id"]
    poll(env, task["id"], "TASK_STATE_COMPLETED")


def test_ambiguous_reply_keeps_input_required(env):
    task = start(env)
    poll(env, task["id"], "TASK_STATE_INPUT_REQUIRED")
    out = rpc(env, "SendMessage", {"message": user_msg("hmm what do you think?", task_id=task["id"])})["result"]["task"]
    assert out["status"]["state"] == "TASK_STATE_INPUT_REQUIRED"
    # no remediation writes (saving the restart-safe copy on the issue is bookkeeping, not an action)
    assert [c for c in env.fake.calls if c[0] not in ("set_property", "get_property")] == []


def test_healthy_model_does_not_raise_false_alarm(env):
    task = start(env, "[ML-CHECK] CreditRank v3.1 weekly automated health verification")
    t = poll(env, task["id"], "TASK_STATE_INPUT_REQUIRED")
    text = t["status"]["message"]["parts"][0]["text"]
    assert "healthy" in text and "Accept and monitor** (recommended)" in text.replace("Option C — ", "")
    report = env.orch.get(task["id"]).report
    assert report["severity"] == "healthy" and report["sla_breaches"] == 0
    rollback = next(o for o in report["options"] if o["id"] == "rollback")
    assert rollback["title"].startswith("Precautionary rollback")  # never "Emergency" when nothing is breached


def test_unknown_model_fails_with_guidance(env):
    task = start(env, "Something unrelated happened")
    t = poll(env, task["id"], "TASK_STATE_FAILED")
    assert "could not identify a monitored model" in t["status"]["message"]["parts"][0]["text"]


def test_legacy_method_names_and_cancel(env):
    out = rpc(env, "message/send", {"message": user_msg(TICKET)})["result"]["task"]
    tid = out["id"]
    poll(env, tid, "TASK_STATE_INPUT_REQUIRED")
    assert rpc(env, "tasks/get", {"id": tid})["result"]["id"] == tid
    assert rpc(env, "tasks/cancel", {"id": tid})["result"]["status"]["state"] == "TASK_STATE_CANCELED"
    again = rpc(env, "CancelTask", {"id": tid})
    assert again["error"]["code"] == -32002
    after = rpc(env, "SendMessage", {"message": user_msg("Option A", task_id=tid)})
    assert after["error"]["code"] == -32004


def test_rpc_errors(env):
    assert rpc(env, "GetTask", {"id": "nope"})["error"]["code"] == -32001
    assert rpc(env, "Bogus", {})["error"]["code"] == -32601
    assert rpc(env, "SendMessage", {})["error"]["code"] == -32602
    assert rpc(env, "SendStreamingMessage", {"message": user_msg("x")})["error"]["code"] == -32004
    r = env.client.post("/a2a/json-rpc", content="{bad", headers=auth(env))
    assert r.json()["error"]["code"] == -32700


def test_without_forwarded_token_decision_is_recorded_but_not_applied(env):
    h = {"authorization": auth(env)["authorization"]}  # no x-forge-oauth-user
    r = env.client.post("/a2a/json-rpc", headers=h, json={"jsonrpc": "2.0", "id": 1, "method": "SendMessage",
                        "params": {"message": user_msg(TICKET)}})
    tid = r.json()["result"]["task"]["id"]
    poll(env, tid, "TASK_STATE_INPUT_REQUIRED")
    assert env.orch.get(tid).model_card is None  # fell back to seeded thresholds
    env.client.post("/a2a/json-rpc", headers=h, json={"jsonrpc": "2.0", "id": 2, "method": "SendMessage",
                    "params": {"message": user_msg("Option B", task_id=tid)}})
    time.sleep(0.5)
    t = env.orch.get(tid)
    assert env.fake.calls == [] and "decision recorded only" in json.dumps(t.actions)


def test_push_notifications_are_delivered(env):
    received = []

    def handler(request: httpx.Request):
        received.append((request.headers.get("x-a2a-notification-token"), json.loads(request.content)))
        return httpx.Response(200)

    env.orch.notifier = PushNotifier(retries=1, backoff=0, client=httpx.Client(transport=httpx.MockTransport(handler)))
    msg = user_msg(TICKET)
    out = rpc(env, "SendMessage", {"message": msg, "configuration": {
        "taskPushNotificationConfig": {"url": "http://hook.test/cb", "token": "tok-1"}}})
    tid = out["result"]["task"]["id"]
    poll(env, tid, "TASK_STATE_INPUT_REQUIRED")
    deadline = time.time() + 3
    while time.time() < deadline and len(received) < 1:
        time.sleep(0.05)
    states = [p["statusUpdate"]["status"]["state"] for _, p in received]
    assert states == ["TASK_STATE_INPUT_REQUIRED"]  # only blocking/terminal states are pushed
    assert all(tok == "tok-1" for tok, _ in received)
    rpc(env, "SendMessage", {"message": user_msg("Option C", task_id=tid)})
    poll(env, tid, "TASK_STATE_COMPLETED")
    deadline = time.time() + 3
    while time.time() < deadline and len(received) < 2:
        time.sleep(0.05)
    assert [p["statusUpdate"]["status"]["state"] for _, p in received] == ["TASK_STATE_INPUT_REQUIRED", "TASK_STATE_COMPLETED"]


def test_push_url_ssrf_guard():
    import pytest
    for bad in ("http://example.com/x", "https://127.0.0.1/x", "https://169.254.169.254/latest", "ftp://x/y", "https://localhost/x"):
        with pytest.raises(ValueError):
            validate_push_url(bad)
    assert validate_push_url("http://localhost:9/x", allow_insecure=True)


def test_invalid_push_config_rejected_in_production(env):
    env.orch.settings = env.orch.settings.model_copy(update={"environment": "production"})
    out = rpc(env, "SendMessage", {"message": user_msg(TICKET), "configuration": {
        "pushNotificationConfig": {"url": "https://127.0.0.1/hook"}}})
    assert out["error"]["code"] == -32602


def test_parse_decision_variants():
    assert parse_decision("Proceed with Option B") == "patch_retrain"
    assert parse_decision("A") == "rollback" and parse_decision("(c)") == "monitor"
    assert parse_decision("roll back now") == "rollback"
    assert parse_decision("", {"decision": "monitor"}) == "monitor"
    assert parse_decision("what is option d?") is None


def test_model_card_parser():
    html = """<table><tbody>
      <tr><th>Min Precision</th><td>0.92</td></tr><tr><th>Max PSI</th><td>0.25</td></tr>
      <tr><th>Max Null Rate</th><td>2.5%</td></tr><tr><th>Owner</th><td>Fraud&nbsp;ML Team</td></tr>
      <tr><th>Previous Stable Version</th><td><strong>v2.3.1</strong></td></tr></tbody></table>"""
    s = parse_model_card(html)
    assert (s.min_precision, s.max_psi, s.max_null_rate) == (0.92, 0.25, 0.025)
    assert s.owner == "Fraud ML Team" and s.previous_stable_version == "v2.3.1"
    assert parse_model_card("").min_precision == 0.90
    assert parse_model_card("<tr><td>Min Precision</td><td>90%</td></tr>").min_precision == 0.9


def test_panel_rest_flow_shares_state_with_a2a(env):
    h = auth(env)
    r = env.client.post("/api/issues/ML-12/diagnose", headers=h, json={"summary": TICKET, "description": ""})
    assert r.status_code == 200 and r.json()["state"] in ("working", "input-required")
    end = time.time() + 10
    while time.time() < end and env.client.get("/api/issues/ML-12/state", headers=h).json()["state"] != "input-required":
        time.sleep(0.05)
    st = env.client.get("/api/issues/ML-12/state", headers=h).json()
    assert st["report"]["health"]["score"] < 70 and len(st["report"]["options"]) == 3
    assert env.client.post("/api/issues/ML-12/decision", headers=h, json={"decision": "nope"}).status_code == 422
    assert env.client.post("/api/issues/ML-12/decision", headers=h, json={"decision": "patch_retrain"}).status_code == 200
    end = time.time() + 10
    while time.time() < end and env.client.get("/api/issues/ML-12/state", headers=h).json()["state"] != "completed":
        time.sleep(0.05)
    st = env.client.get("/api/issues/ML-12/state", headers=h).json()
    assert st["state"] == "completed" and st["decision"] == "patch_retrain"
    assert any(a["actor"] == "human" for a in st["audit"])
    # second decision is refused
    assert env.client.post("/api/issues/ML-12/decision", headers=h, json={"decision": "monitor"}).status_code == 409
    assert env.client.get("/api/issues/bad key/state", headers=h).status_code in (400, 404)


def test_csv_upload_endpoint(env):
    import io
    from app.datasets.scenarios import load_scenario_data
    ref, prod = load_scenario_data("fraudshield")
    files = {"reference": ("ref.csv", ref.to_csv(index=False), "text/csv"),
             "production": ("prod.csv", prod.to_csv(index=False), "text/csv")}
    r = env.client.post("/api/diagnostics/csv", headers=auth(env), files=files, data={"model_name": "Custom", "min_precision": "0.9"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["slices"][0]["description"] == "os_version = Android 14 & zip_code = NULL"
    bad = env.client.post("/api/diagnostics/csv", headers=auth(env), files={
        "reference": ("a.csv", "x\n1\n", "text/csv"), "production": ("b.csv", "x\n1\n", "text/csv")})
    assert bad.status_code == 400
