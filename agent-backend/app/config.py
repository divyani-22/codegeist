from __future__ import annotations

from functools import lru_cache
from typing import Optional

from pydantic import AliasChoices, Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", populate_by_name=True)

    environment: str = "production"  # production | development
    # `forge register` writes app.id = ari:cloud:ecosystem::app/<UUID>. Either the full ARI or the bare UUID works,
    # under APP_ID or FORGE_APP_ID.
    forge_app_id: str = Field("", validation_alias=AliasChoices("FORGE_APP_ID", "APP_ID", "forge_app_id"))
    fit_jwks_url: str = "https://forge.cdn.prod.atlassian-dev.net/.well-known/jwks.json"
    fit_issuer: str = "forge/invocation-token"
    fit_leeway_seconds: int = 30
    # Development only: skip FIT verification. Refused unless environment == development.
    allow_insecure_dev: bool = False
    public_base_url: str = "http://localhost:8000"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    push_timeout_seconds: float = 10.0
    # Optional: comma-separated host suffixes push webhooks must match (e.g. "atlassian.com,atlassian.net"). Empty = any public https host.
    push_allowed_hosts: str = ""
    # Experimental, off by default: if Atlassian rejects the Forge OAuth tokens on a push callback, also try the
    # inbound Forge Invocation Token as the last candidate (only ever sent to atlassian.com / atlassian.net hosts).
    push_fit_fallback: bool = False
    data_dir: Optional[str] = None  # persist task state as JSON when set

    @field_validator("forge_app_id")
    @classmethod
    def _bare_app_id(cls, v: str) -> str:
        return v.strip().rsplit("/", 1)[-1]

    @property
    def push_host_suffixes(self) -> list[str]:
        return [h.strip().lower().lstrip(".") for h in self.push_allowed_hosts.split(",") if h.strip()]

    @property
    def fit_audience(self) -> str:
        return f"ari:cloud:ecosystem::app/{self.forge_app_id}"

    @model_validator(mode="after")
    def _guard(self):
        if self.allow_insecure_dev and self.environment != "development":
            raise ValueError("ALLOW_INSECURE_DEV may only be set when ENVIRONMENT=development")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


def reset_settings_cache() -> None:
    get_settings.cache_clear()
