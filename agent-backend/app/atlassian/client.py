"""Minimal Jira / Confluence REST client using the token Forge forwards to the remote."""
from __future__ import annotations

import logging
import json
import re
from dataclasses import dataclass
from typing import Any, Optional

import httpx

from ..ml.schemas import SlaThresholds
from .modelcard import parse_model_card

log = logging.getLogger("modelaudit.atlassian")
ISSUE_KEY = re.compile(r"^[A-Z][A-Z0-9_]+-\d+$")
ALLOWED_LABELS = {"ml-rollback-approved", "ml-remediation-planned", "ml-monitor-accepted"}
GATEWAY = "https://api.atlassian.com"


@dataclass
class Credentials:
    token: str
    cloud_id: str
    jira_base: Optional[str] = None  # from FIT app.apiBaseUrl when present
    push_tokens: tuple = ()  # every Forge OAuth token received (system first), used only for push callbacks

    @property
    def jira(self) -> str:
        return (self.jira_base or f"{GATEWAY}/ex/jira/{self.cloud_id}").rstrip("/")

    @property
    def confluence(self) -> str:
        return f"{GATEWAY}/ex/confluence/{self.cloud_id}"


@dataclass
class ModelCard:
    page_id: str
    title: str
    url: str
    sla: SlaThresholds


def adf_paragraphs(*lines: str) -> dict:
    return {"type": "doc", "version": 1, "content": [
        {"type": "paragraph", "content": [{"type": "text", "text": t}]} for t in lines if t]}


class AtlassianError(Exception):
    pass


class AtlassianClient:
    def __init__(self, creds: Credentials, http: Optional[httpx.Client] = None):
        self.c = creds
        self.http = http or httpx.Client(timeout=15.0)

    def _req(self, method: str, url: str, **kw) -> Any:
        headers = {"Authorization": f"Bearer {self.c.token}", "Accept": "application/json", **kw.pop("headers", {})}
        r = self.http.request(method, url, headers=headers, **kw)
        if r.status_code >= 400:
            raise AtlassianError(f"{method} {url.split('?')[0].replace(GATEWAY, '')} -> {r.status_code}: {r.text[:200]}")
        return r.json() if r.content and "json" in r.headers.get("content-type", "") else None

    @staticmethod
    def check_key(key: str) -> str:
        if not ISSUE_KEY.match(key or ""):
            raise AtlassianError(f"invalid issue key: {key!r}")
        return key

    # ------------------------------------------------------------------ Jira
    def get_issue(self, key: str) -> dict:
        return self._req("GET", f"{self.c.jira}/rest/api/3/issue/{self.check_key(key)}?fields=summary,description,project,issuetype,labels")

    def issue_key_for_id(self, issue_id: str) -> Optional[str]:
        if not str(issue_id).isdigit():
            raise ValueError("issue id must be numeric")
        return (self._req("GET", f"{self.c.jira}/rest/api/3/issue/{int(issue_id)}?fields=summary") or {}).get("key")

    def myself(self) -> str:
        return (self._req("GET", f"{self.c.jira}/rest/api/3/myself") or {}).get("displayName", "unknown user")

    def user_display_name(self, account_id: str) -> Optional[str]:
        data = self._req("GET", f"{self.c.jira}/rest/api/3/user", params={"accountId": account_id})
        return (data or {}).get("displayName")

    def add_labels(self, key: str, labels: list[str]) -> None:
        bad = [l for l in labels if l not in ALLOWED_LABELS]
        if bad:
            raise AtlassianError(f"label not allowed: {bad}")
        self._req("PUT", f"{self.c.jira}/rest/api/3/issue/{self.check_key(key)}",
                  json={"update": {"labels": [{"add": l} for l in labels]}})

    def set_issue_property(self, key: str, name: str, value: dict) -> None:
        """Stores a small JSON value under an issue property (searchable in JQL once the manifest indexes its paths)."""
        if not re.fullmatch(r"[A-Za-z0-9._-]{1,255}", name or ""):
            raise AtlassianError(f"invalid property name: {name!r}")
        if len(json.dumps(value)) > 4000:
            raise AtlassianError("issue property value too large")
        self._req("PUT", f"{self.c.jira}/rest/api/3/issue/{self.check_key(key)}/properties/{name}", json=value)

    def add_comment(self, key: str, *lines: str) -> None:
        self._req("POST", f"{self.c.jira}/rest/api/3/issue/{self.check_key(key)}/comment", json={"body": adf_paragraphs(*lines)})

    def attach_markdown(self, key: str, filename: str, content: str) -> None:
        self._req("POST", f"{self.c.jira}/rest/api/3/issue/{self.check_key(key)}/attachments",
                  headers={"X-Atlassian-Token": "no-check"}, files={"file": (filename, content.encode(), "text/markdown")})

    def _subtask_type(self, project_id: str) -> Optional[str]:
        types = self._req("GET", f"{self.c.jira}/rest/api/3/issuetype/project?projectId={project_id}") or []
        for t in types:
            if t.get("subtask"):
                return t["id"]
        return None

    def existing_subtask(self, parent_key: str, summary: str) -> Optional[str]:
        """Key of a subtask of `parent_key` with exactly this summary, so approving twice never duplicates work."""
        data = self._req("GET", f"{self.c.jira}/rest/api/3/issue/{self.check_key(parent_key)}", params={"fields": "subtasks"})
        for st in ((data or {}).get("fields") or {}).get("subtasks") or []:
            if ((st.get("fields") or {}).get("summary") or "").strip() == summary[:250].strip():
                return st.get("key")
        return None

    def create_subtask(self, parent_key: str, summary: str, description: str, high_priority: bool = False) -> dict:
        try:
            if (found := self.existing_subtask(parent_key, summary)):
                return {"key": found, "existing": True}
        except AtlassianError:
            log.warning("could not check existing subtasks; creating a new one")
        parent = self.get_issue(parent_key)
        project_id = parent["fields"]["project"]["id"]
        st = self._subtask_type(project_id)
        fields: dict[str, Any] = {"project": {"id": project_id}, "summary": summary[:250],
                                  "description": adf_paragraphs(description), "labels": ["modelaudit"]}
        if st:
            fields["issuetype"] = {"id": st}
            fields["parent"] = {"key": parent_key}
        else:
            fields["issuetype"] = {"name": "Task"}
        if high_priority:
            try:
                return self._create(fields | {"priority": {"name": "High"}}, parent_key, st is None)
            except AtlassianError:
                pass
        return self._create(fields, parent_key, st is None)

    def _create(self, fields: dict, parent_key: str, link: bool) -> dict:
        created = self._req("POST", f"{self.c.jira}/rest/api/3/issue", json={"fields": fields})
        if link:
            self._req("POST", f"{self.c.jira}/rest/api/3/issueLink", json={
                "type": {"name": "Relates"}, "inwardIssue": {"key": parent_key}, "outwardIssue": {"key": created["key"]}})
        return created

    def issue_created(self, key: str) -> Optional[str]:
        """The issue's creation timestamp (ISO text), used only to state a date gap between incidents."""
        d = self._req("GET", f"{self.c.jira}/rest/api/3/issue/{self.check_key(key)}", params={"fields": "created"})
        return ((d or {}).get("fields") or {}).get("created")

    def search_related_issues(self, model_name: str, exclude_key: Optional[str] = None) -> list[dict]:
        safe = re.sub(r"[^A-Za-z0-9 ._-]", " ", model_name).strip()
        if not safe:
            return []
        jql = f'summary ~ "{safe}"' + (f" AND key != {self.check_key(exclude_key)}" if exclude_key else "") + " ORDER BY created DESC"
        data = self._req("GET", f"{self.c.jira}/rest/api/3/search/jql",
                         params={"jql": jql, "fields": "summary,status,labels,created", "maxResults": 10})
        return (data or {}).get("issues") or []

    # ------------------------------------------------------------ Confluence
    def search_related_pages(self, model_name: str) -> list[dict]:
        """Pages that discuss the model (postmortems, decisions), excluding the Model Cards themselves."""
        safe = re.sub(r"[^A-Za-z0-9 ._-]", " ", model_name).strip()
        if not safe:
            return []
        cql = f'type = page AND text ~ "{safe}" AND title !~ "Model Card"'
        data = self._req("GET", f"{self.c.confluence}/wiki/rest/api/content/search", params={"cql": cql, "limit": 5})
        out = []
        for r in (data or {}).get("results") or []:
            links = r.get("_links", {})
            out.append({"title": r.get("title", ""), "url": links.get("base", "") + links.get("webui", "")})
        return out

    def find_model_card(self, model_name: str) -> Optional[ModelCard]:
        safe = re.sub(r"[^A-Za-z0-9 ._-]", " ", model_name).strip()
        cql = f'type = page AND title ~ "Model Card" AND title ~ "{safe}"'
        data = self._req("GET", f"{self.c.confluence}/wiki/rest/api/content/search",
                         params={"cql": cql, "expand": "body.storage,version", "limit": 1})
        results = (data or {}).get("results") or []
        if not results:
            return None
        pg = results[0]
        links = pg.get("_links", {})
        return ModelCard(page_id=str(pg["id"]), title=pg.get("title", ""),
                         url=(links.get("base", "") + links.get("webui", "")),
                         sla=parse_model_card(pg["body"]["storage"]["value"]))

    def append_changelog(self, page_id: str, entry_html: str) -> None:
        pg = self._req("GET", f"{self.c.confluence}/wiki/api/v2/pages/{int(page_id)}", params={"body-format": "storage"})
        body = pg["body"]["storage"]["value"]
        row = f"<tr>{entry_html}</tr>"
        head = "ModelAudit changelog</h2>"
        i = body.find(head)
        end = body.find("</tr>", i) if i >= 0 else -1
        if end >= 0:  # insert directly under the header row so newest entries come first
            end += len("</tr>")
            body = body[:end] + row + body[end:]
        else:
            body += (f"<h2>{head}<table><tbody><tr><th>Time (UTC)</th><th>Event</th><th>Details</th></tr>"
                     f"{row}</tbody></table>")
        self._req("PUT", f"{self.c.confluence}/wiki/api/v2/pages/{int(page_id)}", json={
            "id": str(page_id), "status": "current", "title": pg["title"],
            "version": {"number": pg["version"]["number"] + 1},
            "body": {"representation": "storage", "value": body}})


def approver_name(client: Any, account_id: Optional[str]) -> str:
    """Display name of the person approving. Never returns a raw account id; failures are logged, not hidden."""
    fallback = "a Jira user"
    try:
        name = client.myself()
        if name and name != "unknown user":
            return name
    except Exception as e:
        log.warning("approver lookup via /myself failed: %s", str(e)[:160])
    if account_id:
        try:
            name = client.user_display_name(account_id)
            if name:
                return name
        except Exception as e:
            log.warning("approver lookup via /user failed: %s", str(e)[:160])
    return fallback
