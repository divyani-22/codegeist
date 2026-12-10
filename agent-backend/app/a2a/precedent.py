"""Organisational memory for an incident: what the team already did about this model, found in Jira and Confluence.

Only facts that exist in those systems are reported (issue status, the decision label ModelAudit itself applied, page
titles). Nothing is inferred about whether an earlier decision "worked".
"""
from __future__ import annotations

from typing import Any, Optional

LABEL_TO_DECISION = {
    "ml-rollback-approved": "rollback",
    "ml-remediation-planned": "patch_retrain",
    "ml-monitor-accepted": "monitor",
}
DECISION_TITLE = {"rollback": "rollback", "patch_retrain": "patch and retrain", "monitor": "accept and monitor"}


def summarise_precedent(model_name: str, issues: list[dict], pages: list[dict], exclude_key: Optional[str]) -> dict[str, Any]:
    incidents: list[dict[str, Any]] = []
    for i in issues:
        key = i.get("key")
        if not key or key == exclude_key:
            continue
        f = i.get("fields") or {}
        status = f.get("status") or {}
        decision = next((LABEL_TO_DECISION[l] for l in f.get("labels") or [] if l in LABEL_TO_DECISION), None)
        incidents.append({
            "key": key, "summary": str(f.get("summary") or "")[:140], "status": status.get("name") or "Unknown",
            "done": (status.get("statusCategory") or {}).get("key") == "done", "decision": decision,
            "created": str(f.get("created") or "")[:10] or None,
        })
    by_decision: dict[str, list[str]] = {}
    for inc in incidents:
        if inc["decision"]:
            by_decision.setdefault(inc["decision"], []).append(inc["key"])
    headline = None
    if incidents:
        headline = f"{len(incidents)} earlier incident{'s' if len(incidents) != 1 else ''} mention {model_name}."
        latest = next((i for i in incidents if i["decision"]), None)
        if latest:
            headline += (f" Most recent recorded decision: {DECISION_TITLE[latest['decision']]} on {latest['key']} "
                         f"({latest['status']}).")
    return {
        "model": model_name,
        "incidents": incidents[:8],
        "pages": [{"title": p["title"], "url": p["url"]} for p in pages[:5] if p.get("title")],
        "byDecision": by_decision,
        "headline": headline,
    }


def fetch_precedent(client: Any, model_name: str, issue_key: Optional[str]) -> dict[str, Any]:
    """Never raises: a failed lookup yields an empty (and labelled) result instead of blocking the diagnosis."""
    issues: list[dict] = []
    pages: list[dict] = []
    errors: list[str] = []
    try:
        issues = client.search_related_issues(model_name, issue_key)
    except Exception as e:
        errors.append(f"Jira search failed: {type(e).__name__}")
    try:
        pages = client.search_related_pages(model_name)
    except Exception as e:
        errors.append(f"Confluence search failed: {type(e).__name__}")
    out = summarise_precedent(model_name, issues, pages, issue_key)
    if errors:
        out["errors"] = errors
    return out
