from __future__ import annotations

from ..config import Settings


def build_agent_card(settings: Settings) -> dict:
    return {
        "name": "ModelAudit",
        "description": ("AI teammate for ML incident forensics. Assign a model-degradation ticket to ModelAudit: it reads the "
                        "Confluence Model Card, runs statistical drift and cohort slice-failure analysis, asks you how to "
                        "remediate, then creates the Jira follow-ups and updates the Model Card changelog."),
        "version": "1.0.0",
        "supportedInterfaces": [{
            "protocolBinding": "JSONRPC", "protocolVersion": "1.0", "tenant": "",
            "url": f"{settings.public_base_url.rstrip('/')}/a2a/json-rpc",
        }],
        "provider": {"organization": "ModelAudit", "url": settings.public_base_url},
        "capabilities": {"streaming": False, "pushNotifications": settings.push_notifications, "extensions": []},
        "securitySchemes": {"forgeInvocationToken": {"httpAuthSecurityScheme": {"scheme": "Bearer", "bearerFormat": "JWT"}}},
        "securityRequirements": [{"schemes": {"forgeInvocationToken": {"list": []}}}],
        "defaultInputModes": ["text/plain", "application/json"],
        "defaultOutputModes": ["text/markdown"],
        "skills": [{
            "id": "ml-forensics", "name": "ML drift and slice-failure diagnostics",
            "description": "PSI/KS/Chi-square drift, 1- and 2-way cohort failure mining and a 5-pillar health score "
                           "compared against Confluence Model Card SLAs.",
            "tags": ["mlops", "drift", "jira", "confluence"],
            "examples": ["FraudShield v2.4 precision dropped 9.2% in production", "Proceed with Option B"],
        }],
    }
