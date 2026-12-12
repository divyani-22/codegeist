import time
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient

from app.a2a.orchestrator import Orchestrator
from app.a2a.push_notifier import PushNotifier
from app.atlassian.client import ModelCard
from app.auth.fit_verifier import FitVerifier, set_verifier
from app.config import Settings, get_settings
from app.main import create_app
from app.ml.schemas import SlaThresholds

APP_ID = "11111111-2222-3333-4444-555555555555"
AUD = f"ari:cloud:ecosystem::app/{APP_ID}"


@pytest.fixture(scope="session")
def keypair():
    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    return priv, priv.public_key()


@pytest.fixture(scope="session")
def other_key():
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


def make_token(priv, **over):
    now = int(time.time())
    claims = {"iss": "forge/invocation-token", "aud": AUD, "iat": now, "nbf": now - 5, "exp": now + 300,
              "principal": "acct-123", "app": {"id": AUD, "installationId": "inst-1"},
              "context": {"cloudId": "cloud-abc"}}
    claims.update(over)
    claims = {k: v for k, v in claims.items() if v is not None}
    return jwt.encode(claims, priv, algorithm="RS256", headers={"kid": "k1"})


class FakeClient:
    """Records every Atlassian write the agent attempts."""
    def __init__(self, sla=None):
        self.calls, self.sla, self.n = [], sla, 0

    def myself(self): return "Dana Engineer"
    def get_issue(self, key):
        return {"fields": {"summary": "[ML-ALERT] FraudShield v2.4 precision dropped 9.2% post-release",
                           "description": None, "project": {"key": "ML", "id": "10000"}}}
    def find_model_card(self, name):
        return ModelCard("4242", f"Model Card: {name} v2.4", "https://x/wiki/p/4242", self.sla or SlaThresholds(
            min_precision=0.90, previous_stable_version="v2.3.1"))
    def search_related_issues(self, model_name, exclude_key=None):
        return [{"key": "ML-2", "fields": {"summary": f"{model_name} v2.3 precision dip", "labels": ["ml-rollback-approved"],
                                           "status": {"name": "Done", "statusCategory": {"key": "done"}}, "created": "2026-03-02T10:00:00.000+0000"}},
                {"key": exclude_key or "ML-1", "fields": {"summary": "self", "labels": [], "status": {"name": "To Do"}}}]
    def search_related_pages(self, model_name):
        return [{"title": f"Postmortem: {model_name} March incident", "url": "https://x/wiki/p/9"}]
    def create_subtask(self, parent, summary, desc, high_priority=False):
        self.n += 1; self.calls.append(("subtask", summary, high_priority)); return {"key": f"ML-{100 + self.n}"}
    def add_labels(self, key, labels): self.calls.append(("labels", tuple(labels)))
    def add_comment(self, key, *lines): self.calls.append(("comment", lines[0]))
    def attach_markdown(self, key, name, content): self.calls.append(("attach", name))
    def append_changelog(self, page, html): self.calls.append(("changelog", page, html))
    # Jira issue entity properties (the restart-safe task copy). Shared dict so a "restarted" orchestrator sees it.
    def get_issue_property(self, key, prop):
        self.calls.append(("get_property", key)); return self.properties.get((key, prop))
    def set_issue_property(self, key, prop, value):
        self.calls.append(("set_property", key)); self.properties[(key, prop)] = value

    @property
    def properties(self):
        if not hasattr(self, "_props"):
            self._props = {}
        return self._props


@pytest.fixture
def env(keypair):
    priv, pub = keypair
    settings = Settings(forge_app_id=APP_ID, environment="development", public_base_url="https://agent.example.com")
    set_verifier(FitVerifier(settings, key_resolver=lambda tok: pub))
    fake = FakeClient()
    push = PushNotifier(retries=1, backoff=0)
    orch = Orchestrator(settings, notifier=push, client_factory=lambda creds: fake if creds else None)
    app = create_app(settings, orch)
    app.dependency_overrides[get_settings] = lambda: settings
    client = TestClient(app)
    yield type("Env", (), dict(client=client, fake=fake, orch=orch, priv=priv, settings=settings, push=push))
    set_verifier(None)


def auth(env, **over):
    return {"authorization": f"Bearer {make_token(env.priv, **over)}", "x-forge-oauth-user": "user-token"}
