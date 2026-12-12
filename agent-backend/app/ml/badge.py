"""The small, queryable summary ModelAudit stores on each analysed Jira issue (and shows as a Confluence byline).

Stored as the issue property `modelaudit`. `INDEXED` lists the paths that forge-app/manifest.yml declares to Jira so
they are searchable in JQL (a test keeps the two in step). Everything is flat and short: no free text from users,
no data rows, no personal data.
"""
from __future__ import annotations

from typing import Any

PROPERTY_KEY = "modelaudit"
INDEXED: dict[str, str] = {  # path -> Jira entity-property type
    "severity": "string", "healthScore": "number", "slaBreaches": "number",
    "incidentKind": "string", "model": "text", "state": "string",
}


def build_property(report: dict[str, Any], state: str, decision: str | None) -> dict[str, Any]:
    cause = str(report.get("root_cause_short") or report.get("root_cause") or "")[:140]
    return {
        "severity": str(report.get("severity", "")),
        "healthScore": int((report.get("health") or {}).get("score", 0)),
        "slaBreaches": int(report.get("sla_breaches", 0)),
        "incidentKind": str(report.get("incident_kind") or "none"),
        "model": f"{report.get('model_name', '')} {report.get('model_version', '')}".strip(),
        "state": state,
        "decision": decision or "",
        "topCause": cause,
        "reportId": str(report.get("report_id", "")),
        "updatedAt": str(report.get("generated_at", "")),
    }
