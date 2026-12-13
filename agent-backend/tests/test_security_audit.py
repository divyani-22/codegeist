"""Pre-deploy audit: credential handling for Atlassian calls and push callbacks."""
import json
import time

import httpx
import pytest

from app.a2a.push_notifier import PushNotifier, validate_push_url
from app.atlassian.client import AtlassianClient, Credentials
from app.config import Settings
from tests.conftest import APP_ID, auth, make_token
from tests.test_a2a_lifecycle import TICKET, poll, rpc, user_msg


# ---------------------------------------------------------------- credentials
def test_app_id_aliases_and_ari_normalisation(monkeypatch):
    assert Settings(forge_app_id=f"ari:cloud:ecosystem::app/{APP_ID}").forge_app_id == APP_ID
    monkeypatch.setenv("APP_ID", f"ari:cloud:ecosystem::app/{APP_ID}")
    monkeypatch.delenv("FORGE_APP_ID", raising=False)
    s = Settings(_env_file=None)
    assert s.forge_app_id == APP_ID and s.fit_audience == f"ari:cloud:ecosystem::app/{APP_ID}"


def test_atlassian_calls_use_forwarded_token_and_cloud_id_from_fit():
    seen = []

    def handler(req: httpx.Request):
        seen.append((str(req.url), req.headers["authorization"]))
        return httpx.Response(200, json={"displayName": "Dana"}, headers={"content-type": "application/json"})

    c = AtlassianClient(Credentials(token="user-token-xyz", cloud_id="cloud-abc"), httpx.Client(transport=httpx.MockTransport(handler)))
    c.myself()
    assert seen[0] == ("https://api.atlassian.com/ex/jira/cloud-abc/rest/api/3/myself", "Bearer user-token-xyz")
    assert c.c.confluence == "https://api.atlassian.com/ex/confluence/cloud-abc"


def test_creds_prefer_user_token_then_system_token_and_reject_foreign_api_base(env):
    captured = {}
    env.orch.client_factory = lambda creds: captured.setdefault("creds", creds) and env.fake

    def go(headers, **claims):
        captured.clear()
        env.client.post("/a2a/json-rpc", headers=headers, json={"jsonrpc": "2.0", "id": 1, "method": "SendMessage",
                        "params": {"message": user_msg("Something unrelated")}})
        time.sleep(0.2)
        return captured.get("creds")

    tok = make_token(env.priv, app={"id": "x", "apiBaseUrl": "https://api.atlassian.com/ex/jira/cloud-abc"})
    both = go({"authorization": f"Bearer {tok}", "x-forge-oauth-user": "U", "x-forge-oauth-system": "S"})
    assert both.token == "U" and both.jira == "https://api.atlassian.com/ex/jira/cloud-abc"
    only_sys = go({"authorization": f"Bearer {tok}", "x-forge-oauth-system": "S"})
    assert only_sys.token == "S"
    evil = make_token(env.priv, app={"id": "x", "apiBaseUrl": "https://evil.example.com/steal"})
    c = go({"authorization": f"Bearer {evil}", "x-forge-oauth-user": "U"})
    assert c.jira == "https://api.atlassian.com/ex/jira/cloud-abc"  # foreign base ignored, derived from cloudId
    assert go({"authorization": f"Bearer {tok}"}) is None  # no forwarded token -> no Atlassian writes


# ----------------------------------------------------------------------- push
def _capture():
    sent = []

    def handler(req: httpx.Request):
        sent.append(req)
        return httpx.Response(200)
    return sent, PushNotifier(retries=1, backoff=0, client=httpx.Client(transport=httpx.MockTransport(handler)))


TASK = {"id": "t1", "contextId": "c1", "status": {"state": "TASK_STATE_COMPLETED"}}


def test_forge_oauth_token_only_goes_to_atlassian_hosts():
    sent, n = _capture()
    n.notify({"url": "https://api.atlassian.com/hook"}, TASK, True, forge_oauth_token="OAUTH")
    n.notify({"url": "https://hooks.attacker.io/hook"}, TASK, True, forge_oauth_token="OAUTH")
    n.notify({"url": "https://atlassian.com.attacker.io/hook"}, TASK, True, forge_oauth_token="OAUTH")
    assert sent[0].headers["authorization"] == "Bearer OAUTH"
    assert "authorization" not in sent[1].headers and "authorization" not in sent[2].headers


def test_forge_token_is_sent_as_bearer_even_when_jira_advertises_forgetoken():
    # Atlassian: "The Authorization header carries the selected app user or app system token as a Bearer value."
    sent, n = _capture()
    cfg = {"url": "https://a2a.atlassian.com/v1/forge/callback/push/x", "authentication": {"scheme": "ForgeToken"}}
    n.notify(cfg, TASK, True, forge_oauth_token=("SYS", "USER"))
    assert sent[0].headers["authorization"] == "Bearer SYS"
    sent2, n2 = _capture()
    n2.notify({"url": "https://hooks.attacker.io/h", "authentication": {"scheme": "ForgeToken"}}, TASK, True,
              forge_oauth_token=("SYS", "USER"))
    assert "authorization" not in sent2[0].headers


def _replying(*codes, headers=None):
    sent, codes = [], list(codes)

    def handler(req: httpx.Request):
        sent.append(req)
        return httpx.Response(codes.pop(0) if codes else 200, headers=headers or {})
    return sent, PushNotifier(retries=3, backoff=0, client=httpx.Client(transport=httpx.MockTransport(handler)))


def test_a_rejected_token_is_not_retried_with_the_other_token_type():
    sent, n = _replying(401)
    assert n.notify({"url": "https://a2a.atlassian.com/cb"}, TASK, True, forge_oauth_token=("SYS", "USER")) is False
    assert len(sent) == 1 and sent[0].headers["authorization"] == "Bearer SYS"


def test_only_429_502_503_are_retried():
    for code in (400, 403, 415):
        sent, n = _replying(code)
        assert n.notify({"url": "https://a2a.atlassian.com/cb"}, TASK, True, forge_oauth_token="SYS") is False
        assert len(sent) == 1
    sent, n = _replying(429, 503, 202, headers={"retry-after": "0"})
    assert n.notify({"url": "https://a2a.atlassian.com/cb"}, TASK, True, forge_oauth_token="SYS") is True
    assert len(sent) == 3


def test_callback_body_is_a_status_update_stream_response():
    sent, n = _capture()
    n.notify({"url": "https://a2a.atlassian.com/cb"}, TASK, True, forge_oauth_token="SYS")
    body = json.loads(sent[0].content)
    assert body == {"statusUpdate": {"taskId": "t1", "contextId": "c1", "status": {"state": "TASK_STATE_COMPLETED"}}}
    assert sent[0].headers["content-type"] == "application/json"


def test_agent_card_push_flag_follows_settings():
    from app.a2a.agent_card import build_agent_card
    from app.config import Settings
    assert build_agent_card(Settings(forge_app_id="x"))["capabilities"]["pushNotifications"] is False
    assert build_agent_card(Settings(forge_app_id="x", push_notifications=True))["capabilities"]["pushNotifications"] is True


def test_caller_registered_credentials_take_precedence():
    sent, n = _capture()
    n.notify({"url": "https://api.atlassian.com/h", "authentication": {"scheme": "Bearer", "credentials": "CALLER"}},
             TASK, True, forge_oauth_token="OAUTH")
    assert sent[0].headers["authorization"] == "Bearer CALLER"


def test_inbound_fit_is_never_echoed_in_push(env):
    sent, notifier = _capture()
    env.orch.notifier = notifier
    fit = make_token(env.priv)
    headers = {"authorization": f"Bearer {fit}", "x-forge-oauth-user": "FORGE-OAUTH-USER"}
    env.orch.settings = env.orch.settings.model_copy(update={"environment": "development"})
    out = env.client.post("/a2a/json-rpc", headers=headers, json={"jsonrpc": "2.0", "id": 1, "method": "SendMessage", "params": {
        "message": user_msg(TICKET), "configuration": {"taskPushNotificationConfig": {"url": "http://localhost:9/cb"}}}})
    tid = out.json()["result"]["task"]["id"]
    poll(env, tid, "TASK_STATE_INPUT_REQUIRED")
    time.sleep(0.3)
    assert sent, "expected a callback"
    for req in sent:
        blob = json.dumps(dict(req.headers)) + req.content.decode()
        assert fit not in blob and "FORGE-OAUTH-USER" not in blob  # localhost is not an Atlassian host
    persisted = json.dumps(env.orch.get(tid).dump())
    assert "FORGE-OAUTH-USER" not in persisted and fit not in persisted  # never written to disk


# ----------------------------------------------------------------------- SSRF
def test_ssrf_guard_and_optional_allowlist():
    for bad in ("https://10.0.0.5/x", "https://192.168.1.1/x", "https://[::1]/x", "https://169.254.169.254/x", "http://api.atlassian.com/x"):
        with pytest.raises(ValueError):
            validate_push_url(bad)
    with pytest.raises(ValueError, match="allowlist"):
        validate_push_url("https://evil.example.com/x", allowed_suffixes=["atlassian.com"])
    with pytest.raises(ValueError, match="allowlist"):
        validate_push_url("https://atlassian.com.evil.io/x", allowed_suffixes=["atlassian.com"])


def test_issue_key_is_found_anywhere_in_the_message():
    from app.a2a.models import find_issue_key, find_issue_id
    assert find_issue_key({"parts": [{"text": "FraudShield dropped"}], "metadata": {"issue": {"key": "MI-3"}}}) == "MI-3"
    assert find_issue_key({"parts": [{"text": "see https://x.atlassian.net/browse/ML-12 now"}]}) == "ML-12"
    assert find_issue_key({"parts": [{"text": "[ML-ALERT] precision dropped 9.2% in v2.4"}]}) is None
    assert find_issue_id({"parts": [{"data": {"issue": "ari:cloud:jira:abc:issue/10003"}}]}) == "10003"
