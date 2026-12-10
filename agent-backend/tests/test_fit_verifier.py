import time

import pytest
from fastapi.testclient import TestClient

from app.auth.fit_verifier import FitError, FitVerifier
from app.config import Settings
from tests.conftest import APP_ID, AUD, auth, make_token


def verifier(pub):
    return FitVerifier(Settings(forge_app_id=APP_ID), key_resolver=lambda t: pub)


def test_valid_token_exposes_claims(keypair):
    priv, pub = keypair
    c = verifier(pub).verify(make_token(priv))
    assert c.cloud_id == "cloud-abc" and c.principal == "acct-123"


@pytest.mark.parametrize("over,msg", [
    ({"exp": int(time.time()) - 600}, "expired"),
    ({"nbf": int(time.time()) + 600}, "not yet valid"),
    ({"aud": "ari:cloud:ecosystem::app/other"}, "audience"),
    ({"iss": "evil"}, "issuer"),
    ({"exp": None}, "invalid token"),
])
def test_rejects_bad_claims(keypair, over, msg):
    priv, pub = keypair
    with pytest.raises(FitError, match=msg):
        verifier(pub).verify(make_token(priv, **over))


def test_rejects_wrong_signature_and_garbage(keypair, other_key):
    priv, pub = keypair
    with pytest.raises(FitError):
        verifier(pub).verify(make_token(other_key))
    with pytest.raises(FitError):
        verifier(pub).verify("not.a.jwt")


def test_rejects_hs256_algorithm_confusion(keypair):
    import jwt
    _, pub = keypair
    forged = jwt.encode({"iss": "forge/invocation-token", "aud": AUD, "exp": int(time.time()) + 60}, "secret", algorithm="HS256")
    with pytest.raises(FitError):
        verifier(pub).verify(forged)


def test_unconfigured_app_id_fails_closed(keypair):
    priv, pub = keypair
    with pytest.raises(FitError, match="FORGE_APP_ID"):
        FitVerifier(Settings(), key_resolver=lambda t: pub).verify(make_token(priv))


def test_dev_bypass_refused_outside_development():
    with pytest.raises(ValueError):
        Settings(allow_insecure_dev=True, environment="production")


def test_endpoints_require_a_valid_fit(env):
    c = env.client
    assert c.post("/a2a/json-rpc", json={}).status_code == 401
    assert c.post("/a2a/json-rpc", json={}, headers={"authorization": "Bearer junk"}).status_code == 401
    assert c.get("/api/scenarios").status_code == 401
    assert c.get("/api/scenarios", headers=auth(env)).status_code == 200
    # public routes
    assert c.get("/health").json()["status"] == "ok"
    assert c.get("/.well-known/agent-card.json").status_code == 200
