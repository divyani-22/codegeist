"""Human-approved remediation: Jira subtasks/labels/comments + Confluence Model Card changelog."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from html import escape
from typing import Optional

from ..atlassian.client import AtlassianClient, AtlassianError
from ..ml.schemas import DiagnosticReport, RemediationOption


@dataclass
class ActionResult:
    action: str
    ok: bool
    detail: str = ""
    skipped: bool = False

    def line(self) -> str:
        label = 'Done' if self.ok else ('Not applied' if self.skipped else 'Failed')
        return f"{label}: {self.action}" + (f" — {self.detail}" if self.detail else "")


def parse_decision(text: str, data: Optional[dict] = None) -> Optional[str]:
    import re
    if data and data.get("decision") in ("rollback", "patch_retrain", "monitor"):
        return data["decision"]
    t = (text or "").lower()
    if re.search(r"roll\s?back", t):
        return "rollback"
    if re.search(r"patch|retrain|schema", t):
        return "patch_retrain"
    if re.search(r"monitor|accept", t):
        return "monitor"
    m = re.search(r"\boption\s+([abc])\b", t) or re.fullmatch(r"\s*\(?([abc])\)?[.\s]*", t)
    return {"a": "rollback", "b": "patch_retrain", "c": "monitor"}.get(m.group(1)) if m else None


def _entry(event: str, details: str, who: str) -> str:
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M")
    return f"<td>{ts}</td><td>{escape(event)}</td><td>{escape(details)} (approved by {escape(who)})</td>"


def execute_option(
    client: Optional[AtlassianClient], option: RemediationOption, report: DiagnosticReport,
    issue_key: Optional[str], model_card_page_id: Optional[str], approver: str,
) -> list[ActionResult]:
    """Runs every step independently so one failure doesn't hide the others."""
    results: list[ActionResult] = []
    if client is None:
        return [ActionResult("Apply remediation in Jira/Confluence", False,
                             "no Atlassian credentials forwarded; decision recorded only", skipped=True)]
    if not issue_key:
        return [ActionResult("Apply remediation in Jira/Confluence", False,
                             "the Jira issue key was not part of the request, so nothing could be attached to an issue; "
                             "decision recorded only. Mention the key (for example MI-3) in your message.", skipped=True)]

    def step(name: str, fn) -> None:
        try:
            out = fn()
            results.append(ActionResult(name, True, out if isinstance(out, str) else ""))
        except (AtlassianError, KeyError, ValueError) as e:
            results.append(ActionResult(name, False, str(e)[:200]))

    ctx = f"{report.model_name} {report.model_version}: {report.root_cause}"
    for title in option.subtasks:
        def make(t=title):
            r = client.create_subtask(issue_key, t, ctx, high_priority=option.id == "rollback")
            return r["key"] + (" (already existed, not duplicated)" if r.get("existing") else "")
        step(f"Create subtask “{title}”", make)
    if option.label:
        step(f"Add label {option.label}", lambda: client.add_labels(issue_key, [option.label]))
    if option.id == "monitor":
        step("Comment rationale on issue", lambda: client.add_comment(
            issue_key, f"ModelAudit: deployment kept live by {approver}.",
            f"Health {report.health.score}/100, {report.sla_breaches} SLA breach(es). {report.root_cause}"))
    step("Attach diagnostic report", lambda: client.attach_markdown(
        issue_key, f"modelaudit-{report.model_name.lower()}-{report.report_id}.md", report.markdown))
    if model_card_page_id:
        event = {"rollback": "Incident rollback" if report.sla_breaches else "Precautionary rollback",
                 "patch_retrain": "Remediation planned", "monitor": "SLA exception" if report.sla_breaches else "Monitoring confirmed"}[option.id]
        step("Append Confluence Model Card changelog", lambda: client.append_changelog(
            model_card_page_id, _entry(event, f"{option.title}. Root cause: {report.root_cause}", approver)))
    else:
        results.append(ActionResult("Append Confluence Model Card changelog", False, "no Model Card linked to this analysis", skipped=True))
    return results
