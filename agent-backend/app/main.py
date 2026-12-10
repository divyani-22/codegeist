from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .a2a.agent_card import build_agent_card
from .a2a.orchestrator import Orchestrator
from .a2a.router import router as a2a_router
from .api import api
from .config import Settings, get_settings


def create_app(settings: Settings | None = None, orchestrator: Orchestrator | None = None) -> FastAPI:
    settings = settings or get_settings()
    logging.basicConfig(level=logging.INFO)
    app = FastAPI(title="ModelAudit A2A agent", version="1.0.0")
    app.state.settings = settings
    app.state.orchestrator = orchestrator or Orchestrator(settings)
    if settings.environment == "development":  # browsers never call this directly in production; Forge does
        app.add_middleware(CORSMiddleware, allow_origins=[o for o in settings.cors_origins.split(",") if o],
                           allow_methods=["*"], allow_headers=["*"])

    @app.get("/health")
    def health():
        return {"status": "ok", "service": "modelaudit-agent", "fitAudienceConfigured": bool(settings.forge_app_id),
                "insecureDev": settings.allow_insecure_dev}

    @app.get("/.well-known/agent-card.json")
    def agent_card():
        return build_agent_card(settings)

    app.include_router(a2a_router)
    app.include_router(api)
    return app


app = create_app()
