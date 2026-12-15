"""Organisational memory for an incident: what the team already did about this model, found in Jira and Confluence.

Only facts that exist in those systems are reported (issue status, the decision label ModelAudit itself applied, page
titles). Nothing is inferred about whether an earlier decision "worked".
"""
from __future__ import annotations

from datetime import date
from typing import Any, Optional

LABEL_TO_DECISION = {
    "ml-rollback-approved": "rollback",
    "ml-remediation-planned": "patch_retrain",
    "ml-monitor-accepted": "monitor",
}
DECISION_TITLE = {"rollback": "rollback", "patch_retrain": "patch and retrain", "monitor": "accept and monitor"}


def _day(value: Optional[str]) -> Optional[date]:
    try:
        return date.fromisoformat(str(value)[:10]) if value else None
    except ValueError:
        return None


def _next_after(incident: dict, others: list[dict], this_created: Optional[str]) -> Optional[dict[str, Any]]:
    """The next incident on this model that was opened after `incident`, as a date gap. A fact about dates, not a verdict."""
    start = _day(incident.get("created"))
    if not start:
        return None
    later: list[tuple[date, str]] = []
    for o in others:
        d = _day(o.get("created"))
        if d and d > start and o["key"] != incident["key"]:
            later.append((d, o["key"]))
    cur = _day(this_created)
    if cur and cur > start:
        later.append((cur, "this incident"))
    if not later:
        return None
    d, key = min(later, key=lambda x: x[0])
    return {"key": key, "days": (d - start).days, "isThis": key == "this incident"}


def summarise_precedent(model_name: str, issues: list[dict], pages: list[dict], exclude_key: Optional[str],
                        this_created: Optional[str] = None) -> dict[str, Any]:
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
    for inc in incidents:
        if inc["decision"]:
            inc["next"] = _next_after(inc, incidents, this_created)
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
            nxt = latest.get("next")
            if nxt:
                what = "this incident" if nxt["isThis"] else nxt["key"]
                headline += f" The next incident on this model, {what}, was opened {nxt['days']} day{'s' if nxt['days'] != 1 else ''} later."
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
    this_created: Optional[str] = None
    if issue_key:
        try:
            this_created = client.issue_created(issue_key)
        except Exception:
            this_created = None  # the date gap is an extra; its absence must never block the diagnosis
    out = summarise_precedent(model_name, issues, pages, issue_key, this_created)
    if errors:
        out["errors"] = errors
    return out
