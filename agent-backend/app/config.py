from __future__ import annotations

from functools import lru_cache
from typing import Optional

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: str = "production"  # production | development
    forge_app_id: str = ""  # UUID part of ari:cloud:ecosystem::app/<id>
    fit_jwks_url: str = "https://forge.cdn.prod.atlassian-dev.net/.well-known/jwks.json"
    fit_issuer: str = "forge/invocation-token"
    fit_leeway_seconds: int = 30
    # Development only: skip FIT verification. Refused unless environment == development.
    allow_insecure_dev: bool = False
    public_base_url: str = "http://localhost:8000"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    push_timeout_seconds: float = 10.0
    data_dir: Optional[str] = None  # persist task state as JSON when set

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
