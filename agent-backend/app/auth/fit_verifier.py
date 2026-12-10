"""Forge Invocation Token (FIT) verification against Atlassian's JWKS.

Validates signature (RS256), `iss`, `aud` (ari:cloud:ecosystem::app/<app id>), `exp` and `nbf`.
"""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any, Callable, Optional

import jwt
from fastapi import Depends, HTTPException, Request
from jwt import PyJWKClient

from ..config import Settings, get_settings


class FitError(Exception):
    pass


@dataclass
class FitClaims:
    raw: dict[str, Any]
    app_id: Optional[str] = None
    cloud_id: Optional[str] = None
    principal: Optional[str] = None
    installation_id: Optional[str] = None
    context: dict[str, Any] = field(default_factory=dict)
    push_tokens: tuple = ()  # tokens usable for push callbacks (set per request by the router, never persisted)

    @classmethod
    def from_payload(cls, p: dict[str, Any]) -> "FitClaims":
        ctx = p.get("context") or {}
        app = p.get("app") or {}
        return cls(
            raw=p, app_id=app.get("id") if isinstance(app, dict) else None,
            cloud_id=ctx.get("cloudId"), principal=p.get("principal"),
            installation_id=app.get("installationId") if isinstance(app, dict) else None, context=ctx,
        )


KeyResolver = Callable[[str], Any]  # token -> signing key


class FitVerifier:
    def __init__(self, settings: Settings, key_resolver: Optional[KeyResolver] = None):
        self.settings = settings
        if key_resolver is None:
            client = PyJWKClient(settings.fit_jwks_url, cache_keys=True, lifespan=3600)
            key_resolver = lambda tok: client.get_signing_key_from_jwt(tok).key  # noqa: E731
        self._resolve = key_resolver

    def verify(self, token: str) -> FitClaims:
        if not self.settings.forge_app_id:
            raise FitError("server misconfigured: FORGE_APP_ID is not set")
        try:
            key = self._resolve(token)
            payload = jwt.decode(
                token, key, algorithms=["RS256"], audience=self.settings.fit_audience,
                issuer=self.settings.fit_issuer, leeway=self.settings.fit_leeway_seconds,
                options={"require": ["exp", "iss", "aud"], "verify_nbf": True, "verify_exp": True},
            )
        except jwt.ExpiredSignatureError as e:
            raise FitError("token expired") from e
        except jwt.ImmatureSignatureError as e:
            raise FitError("token not yet valid (nbf)") from e
        except jwt.InvalidAudienceError as e:
            raise FitError("audience does not match this Forge app") from e
        except jwt.InvalidIssuerError as e:
            raise FitError("unexpected issuer") from e
        except jwt.PyJWTError as e:
            raise FitError(f"invalid token: {e}") from e
        except Exception as e:  # JWKS fetch failures
            raise FitError(f"unable to resolve signing key: {e}") from e
        return FitClaims.from_payload(payload)


_verifier: Optional[FitVerifier] = None


def get_verifier() -> FitVerifier:
    global _verifier
    if _verifier is None:
        _verifier = FitVerifier(get_settings())
    return _verifier


def set_verifier(v: Optional[FitVerifier]) -> None:
    global _verifier
    _verifier = v


def require_fit(request: Request, settings: Settings = Depends(get_settings)) -> FitClaims:
    """FastAPI dependency: enforces a valid FIT bearer token (or the explicit dev bypass)."""
    if settings.allow_insecure_dev and settings.environment == "development":
        return FitClaims(raw={"dev": True}, cloud_id="dev-site", principal="dev-user")
    auth = request.headers.get("authorization", "")
    if not auth.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="missing bearer token")
    try:
        return get_verifier().verify(auth[7:].strip())
    except FitError as e:
        raise HTTPException(status_code=401, detail=str(e))
