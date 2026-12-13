"""Task state machine: submitted -> working -> input-required -> working -> completed | failed | canceled."""
from __future__ import annotations

import json
import logging
import threading
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Optional

from ..atlassian.client import ISSUE_KEY, AtlassianClient, AtlassianError, Credentials, ModelCard
from ..config import Settings
from ..datasets.scenarios import find_scenario, find_version, load_scenario_data
from ..ml.badge import PROPERTY_KEY, build_property
from ..ml.pipeline import run_diagnostics
from ..ml.schemas import DiagnosticReport, SlaThresholds
from .models import (
    INVALID_PARAMS, TASK_NOT_CANCELABLE, TASK_NOT_FOUND, UNSUPPORTED_OPERATION, RpcError, TaskState,
    agent_message, find_issue_id, find_issue_key, message_data, message_shape, message_text, new_id, now, text_part,
)
from .precedent import fetch_precedent
from .push_notifier import PushNotifier, validate_push_url
from .remediation import ActionResult, execute_option, parse_decision

log = logging.getLogger("modelaudit.orchestrator")
ClientFactory = Callable[[Optional[Credentials]], Optional[AtlassianClient]]


def _default_factory(creds: Optional[Credentials]) -> Optional[AtlassianClient]:
    return AtlassianClient(creds) if creds else None


@dataclass
class TaskRecord:
    id: str
    context_id: str
    state: TaskState = TaskState.WORKING
    status_message: Optional[dict] = None
    artifacts: list[dict] = field(default_factory=list)
    history: list[dict] = field(default_factory=list)
    updated: str = field(default_factory=now)
    issue_key: Optional[str] = None
    project_key: Optional[str] = None
    model_card: Optional[dict] = None
    report: Optional[dict] = None
    precedent: Optional[dict] = None
    audit: list[dict] = field(default_factory=list)
    push: Optional[dict] = None
    push_bearer: Optional[tuple] = None  # Forge OAuth tokens, memory only (never persisted or returned)
    decision: Optional[str] = None
    actions: list[dict] = field(default_factory=list)
    source: str = "a2a"
    note: str = ""

    def wire(self) -> dict:
        status: dict[str, Any] = {"state": self.state.wire, "timestamp": self.updated}
        if self.status_message:
            status["message"] = self.status_message
        return {"id": self.id, "contextId": self.context_id, "status": status,
                "artifacts": self.artifacts, "history": self.history[-20:]}

    def dump(self) -> dict:
        d = {k: v for k, v in self.__dict__.items() if k not in ("push", "push_bearer")}
        d["state"] = self.state.value
        return d


def _adf_text(node: Any) -> str:
    if isinstance(node, str):
        return node
    if isinstance(node, dict):
        if node.get("type") == "text":
            return node.get("text", "")
        return " ".join(_adf_text(c) for c in node.get("content", []))
    return ""


class Orchestrator:
    def __init__(self, settings: Settings, notifier: Optional[PushNotifier] = None,
                 client_factory: ClientFactory = _default_factory, workers: int = 4):
        self.settings = settings
        self.notifier = notifier or PushNotifier(settings.push_timeout_seconds)
        self.client_factory = client_factory
        self._lock = threading.RLock()
        self._tasks: dict[str, TaskRecord] = {}
        self._by_issue: dict[str, str] = {}
        self._pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="modelaudit")
        self._path = Path(settings.data_dir) / "tasks.json" if settings.data_dir else None
        self._load()

    # ------------------------------------------------------------ persistence
    def _load(self) -> None:
        if not self._path or not self._path.exists():
            return
        try:
            for d in json.loads(self._path.read_text(encoding="utf-8")):
                d["state"] = TaskState(d["state"])
                if d["state"] in (TaskState.WORKING, TaskState.SUBMITTED):
                    d["state"], d["note"] = TaskState.FAILED, "interrupted by restart"
                t = TaskRecord(**d)
                self._tasks[t.id] = t
                if t.issue_key:
                    self._by_issue[t.issue_key] = t.id
        except Exception:  # corrupt file must not stop the service
            log.exception("could not load persisted tasks")

    def _persist(self) -> None:
        if not self._path:
            return
        try:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self._path.with_suffix(".tmp")
            tmp.write_text(json.dumps([t.dump() for t in self._tasks.values()]), encoding="utf-8")
            tmp.replace(self._path)
        except OSError:
            log.exception("could not persist tasks")

    # -------------------------------------------------------------- helpers
    def _audit(self, t: TaskRecord, actor: str, event: str) -> None:
        t.audit.append({"ts": now(), "actor": actor, "event": event})

    def _publish_property(self, t: TaskRecord, client: Any) -> None:
        """Best effort: mirror a one-line summary onto the Jira issue so it is searchable. Never fails the task."""
        if not (client and t.issue_key and t.report):
            return
        try:
            client.set_issue_property(t.issue_key, PROPERTY_KEY, build_property(t.report, t.state.value, t.decision))
        except Exception as e:
            self._audit(t, "system", f"Could not set the Jira issue property ({type(e).__name__})")

    def latest_for_model(self, model_name: str) -> Optional[TaskRecord]:
        """Most recently updated analysed task for a model name (case-insensitive), or None."""
        want = (model_name or "").strip().lower()
        hits = [t for t in self._tasks.values() if t.report and str(t.report.get("model_name", "")).lower() == want]
        return max(reversed(hits), key=lambda t: t.updated, default=None)  # timestamps are 1 s wide: on a tie the later task wins

    def latest_per_model(self) -> list[TaskRecord]:
        """The most recently updated analysed task for each distinct model name, newest first."""
        best: dict[str, TaskRecord] = {}
        for t in list(self._tasks.values()):
            if not t.report:
                continue
            name = str(t.report.get("model_name", "")).strip().lower()
            if name and (name not in best or t.updated >= best[name].updated):
                best[name] = t
        return sorted(best.values(), key=lambda t: t.updated, reverse=True)

    def _set(self, t: TaskRecord, state: TaskState, text: str, artifacts: Optional[list[dict]] = None,
             meta: Optional[dict] = None) -> None:
        with self._lock:
            if t.state.terminal and state != t.state:
                return  # e.g. canceled while background work was running
            msg = agent_message(t.id, t.context_id, [text_part(text)])
            if meta:
                msg["metadata"] = meta
            t.state, t.status_message, t.updated = state, msg, now()
            t.history.append(msg)
            if artifacts:
                t.artifacts.extend(artifacts)
            self._persist()
            push, wire, bearer = t.push, t.wire(), t.push_bearer
        # A2A push contract: call back when the task reaches a terminal or blocking state.
        if push and (state.terminal or state == TaskState.INPUT_REQUIRED):
            self._pool.submit(self.notifier.notify, push, wire, True, bearer)

    def get(self, task_id: str) -> TaskRecord:
        t = self._tasks.get(task_id)
        if not t:
            raise RpcError(TASK_NOT_FOUND, f"task {task_id} not found")
        return t

    def for_issue(self, key: str) -> Optional[TaskRecord]:
        tid = self._by_issue.get(key)
        return self._tasks.get(tid) if tid else None

    def wait(self, task_id: str, timeout: float = 20.0) -> TaskRecord:
        """Test helper: block until the task leaves `working`."""
        import time
        end = time.time() + timeout
        while time.time() < end:
            t = self.get(task_id)
            if t.state != TaskState.WORKING:
                return t
            time.sleep(0.02)
        return self.get(task_id)

    def set_push(self, task_id: str, cfg: dict) -> None:
        t = self.get(task_id)
        self._valid_push(cfg)
        t.push = cfg

    def _valid_push(self, cfg: dict) -> dict:
        try:
            validate_push_url(cfg.get("url", ""), allow_insecure=self.settings.environment == "development",
                              allowed_suffixes=self.settings.push_host_suffixes)
        except ValueError as e:
            raise RpcError(INVALID_PARAMS, f"invalid push notification config: {e}")
        return {k: cfg.get(k) for k in ("url", "token", "authentication") if cfg.get(k)}

    # --------------------------------------------------------------- submit
    def submit(self, message: dict, creds: Optional[Credentials] = None, push: Optional[dict] = None,
               approver: str = "unknown user", source: str = "a2a", push_tokens: tuple = ()) -> TaskRecord:
        ctx = message_data(message).get("jira") or {}
        if not isinstance(ctx, dict):
            ctx = {}
        text = message_text(message)
        key = ctx.get("issueKey") or find_issue_key(message)
        if not key and creds and (iid := find_issue_id(message)):  # resolve a numeric issue id to its key
            try:
                client = self.client_factory(creds)
                key = client.issue_key_for_id(iid) if client else None
            except Exception:
                log.warning("could not resolve issue id to a key")
        log.info("task message shape=%s issue_key_found=%s", message_shape(message), bool(key))
        if key and not ISSUE_KEY.match(str(key)):
            raise RpcError(INVALID_PARAMS, "invalid issue key")
        t = TaskRecord(id=new_id(), context_id=message.get("contextId") or new_id(), issue_key=key,
                       project_key=ctx.get("projectKey"), source=source)
        if push:
            t.push = self._valid_push(push)
        t.push_bearer = push_tokens or ((creds.push_tokens or (creds.token,)) if creds else None)
        user_msg = dict(message, taskId=t.id, contextId=t.context_id)
        t.history.append(user_msg)
        with self._lock:
            self._tasks[t.id] = t
            if key:
                self._by_issue[key] = t.id
        self._audit(t, "system", "Task received" + (f" for {key}" if key else ""))
        self._set(t, TaskState.WORKING, "ModelAudit is analysing drift, cohort slices and the Confluence Model Card…")
        self._pool.submit(self._diagnose, t.id, ctx, text, creds)
        return t

    def _diagnose(self, tid: str, ctx: dict, text: str, creds: Optional[Credentials]) -> None:
        t = self._tasks[tid]
        try:
            client = self.client_factory(creds)
            summary, desc = ctx.get("summary") or "", ctx.get("description") or ""
            if client and t.issue_key and not summary:
                try:
                    f = client.get_issue(t.issue_key)["fields"]
                    summary, desc = f.get("summary", ""), _adf_text(f.get("description"))
                    t.project_key = (f.get("project") or {}).get("key")
                    self._audit(t, "agent", f"Read Jira issue {t.issue_key}")
                except AtlassianError as e:
                    self._audit(t, "agent", f"Could not read Jira issue: {e}")
            blob = f"{summary}\n{desc}\n{text}"
            sc = find_scenario(blob)
            if not sc:
                return self._set(t, TaskState.FAILED,
                                 "I could not identify a monitored model in this request. Mention a model such as "
                                 "FraudShield, ChurnGuard or CreditRank, or use the ModelAudit project page to upload CSVs.")
            sla: SlaThresholds = sc.sla
            card = ctx.get("modelCard") or {}
            source = "seeded defaults (no Model Card reachable)"
            if card.get("sla"):
                sla, source = SlaThresholds(**card["sla"]), "Model Card supplied by Forge app"
                t.model_card = {k: card.get(k) for k in ("pageId", "title", "url")}
            elif client:
                try:
                    found: Optional[ModelCard] = client.find_model_card(sc.model_name)
                except AtlassianError as e:
                    found = None
                    self._audit(t, "agent", f"Confluence lookup failed: {e}")
                if found:
                    sla, source = found.sla, f"Confluence “{found.title}”"
                    t.model_card = {"pageId": found.page_id, "title": found.title, "url": found.url}
            self._audit(t, "agent", f"SLA thresholds from {source}")
            ref, prod = load_scenario_data(sc.id)
            report = run_diagnostics(ref, prod, sc.model_name, find_version(blob, sc.model_version), sla,
                                     sc.features, sc.slice_columns, sc.id)
            t.report = report.model_dump()
            self._audit(t, "agent", f"Diagnostics complete: health {report.health.score}/100, {report.sla_breaches} SLA breach(es)")
            if client:
                t.precedent = fetch_precedent(client, sc.model_name, t.issue_key)
                n = len(t.precedent["incidents"])
                self._audit(t, "agent", f"Searched Jira and Confluence for earlier incidents: {n} incident(s), "
                                        f"{len(t.precedent['pages'])} related page(s)")
            self._audit(t, "agent", "Awaiting human decision")
            art = {"artifactId": f"report-{report.report_id}", "name": "ModelAudit diagnostic report",
                   "description": "Drift, cohort and SLA analysis", "parts": [text_part(report.markdown)]}
            self._set(t, TaskState.INPUT_REQUIRED, self._prompt(report, t.precedent), [art],
                      {"modelaudit": {"options": [o.id for o in report.options], "healthScore": report.health.score}})
            self._publish_property(t, client)
        except Exception as e:  # never leave a task stuck in `working`
            log.exception("diagnostics failed")
            self._audit(t, "system", f"Diagnostics failed: {type(e).__name__}")
            self._set(t, TaskState.FAILED, f"Diagnostics failed: {e}")

    @staticmethod
    def _prompt(r: DiagnosticReport, precedent: Optional[dict] = None) -> str:
        lines = [f"**{r.headline}**", ""]
        if precedent and precedent.get("headline"):
            lines += [f"Context from your Jira history: {precedent['headline']}", ""]
        lines += ["How should I proceed? Reply with the option letter or name (for example "
                 "“Proceed with Option B”), or approve in the ModelAudit issue panel.", ""]
        for letter, o in zip("ABC", r.options):
            lines.append(f"- **Option {letter} — {o.title}**{' (recommended)' if o.recommended else ''}: {o.summary}")
        return "\n".join(lines)

    # -------------------------------------------------------------- respond
    def respond(self, t: TaskRecord, message: dict, creds: Optional[Credentials], approver: str) -> TaskRecord:
        if t.state.terminal:
            raise RpcError(UNSUPPORTED_OPERATION, f"task is already {t.state.value}")
        if t.state != TaskState.INPUT_REQUIRED:
            raise RpcError(UNSUPPORTED_OPERATION, "task is still working; wait for it to ask for input")
        t.history.append(dict(message, taskId=t.id, contextId=t.context_id))
        if creds:
            t.push_bearer = creds.push_tokens or (creds.token,)
        decision = parse_decision(message_text(message), message_data(message))
        if not decision:
            self._set(t, TaskState.INPUT_REQUIRED, "I could not tell which option you chose. Reply with **Option A** "
                      "(rollback), **Option B** (schema patch & retrain) or **Option C** (accept & monitor).")
            return t
        return self.decide(t.id, decision, creds, approver, via="conversation")

    def decide(self, task_id: str, decision: str, creds: Optional[Credentials], approver: str, via: str = "panel") -> TaskRecord:
        t = self.get(task_id)
        with self._lock:
            if t.state != TaskState.INPUT_REQUIRED or not t.report:
                raise RpcError(UNSUPPORTED_OPERATION, f"task is {t.state.value}, not awaiting a decision")
            if decision not in {o["id"] for o in t.report["options"]}:
                raise RpcError(INVALID_PARAMS, f"unknown decision {decision!r}")
            stale = self._stale_reason(t, creds)
            if stale:
                self._audit(t, "system", f"Approval blocked: {stale}")
                raise RpcError(UNSUPPORTED_OPERATION, f"{stale} Re-run the analysis, then approve again.")
            t.decision = decision
        self._audit(t, "human", f"{approver} approved “{decision}” via {via}")
        self._set(t, TaskState.WORKING, f"Executing approved option **{decision}**…")
        self._pool.submit(self._execute, t.id, decision, creds, approver)
        return t

    def _stale_reason(self, t: TaskRecord, creds: Optional[Credentials]) -> Optional[str]:
        """An approval is only valid for the thresholds it was analysed against. Re-reads the Model Card and compares.
        If Confluence cannot be reached the check is skipped (recorded in the audit trail), so an outage never blocks a fix."""
        client = self.client_factory(creds)
        if not client or not t.report:
            return None
        try:
            found: Optional[ModelCard] = client.find_model_card(t.report["model_name"])
        except Exception as e:
            self._audit(t, "system", f"Could not re-check the Model Card before approval ({type(e).__name__}); proceeding")
            return None
        if found and found.sla.model_dump() != t.report["sla"]:
            return "The Model Card thresholds changed after this analysis was run."
        return None

    def _execute(self, tid: str, decision: str, creds: Optional[Credentials], approver: str) -> None:
        t = self._tasks[tid]
        try:
            report = DiagnosticReport(**t.report)
            option = next(o for o in report.options if o.id == decision)
            client = self.client_factory(creds)
            card = t.model_card or {}
            results: list[ActionResult] = execute_option(client, option, report, t.issue_key, card.get("pageId"), approver)
            t.actions = [r.__dict__ for r in results]
            for r in results:
                self._audit(t, "agent", r.line())
            ok = sum(r.ok for r in results)
            summary = "\n".join(f"- {r.line()}" for r in results)
            if client and results and ok == 0:
                return self._set(t, TaskState.FAILED, f"Option **{option.title}** was approved but every action failed:\n{summary}")
            self._audit(t, "system", "Task completed")
            self._set(t, TaskState.COMPLETED, f"**{option.title}** approved by {approver}.\n\n{summary}")
            self._publish_property(t, client)
        except Exception as e:
            log.exception("execution failed")
            self._set(t, TaskState.FAILED, f"Remediation failed: {e}")

    def cancel(self, task_id: str) -> TaskRecord:
        t = self.get(task_id)
        if t.state.terminal:
            raise RpcError(TASK_NOT_CANCELABLE, f"task is already {t.state.value}")
        self._audit(t, "human", "Task canceled")
        self._set(t, TaskState.CANCELED, "Task canceled.")
        return t
