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
# A copy of each waiting or finished task is kept on its Jira issue (an issue entity property), so a backend
# restart or the free host going to sleep does not lose a task that is waiting for a human decision.
TASK_PROPERTY = "modelaudit.task"
SNAPSHOT_STATES = (TaskState.INPUT_REQUIRED, TaskState.COMPLETED, TaskState.FAILED, TaskState.CANCELED)
MAX_SNAPSHOT_BYTES = 30_000  # Jira caps an entity property value at 32 KB
RESTORE_MISS_TTL = 60.0  # seconds to remember "this issue has no saved task" so panel polls do not repeat the lookup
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
        self._restore_misses: dict[str, float] = {}
        self._load()

    # ------------------------------------------------------------ persistence
    def _load(self) -> None:
        if not self._path or not self._path.exists():
            return
        try:
            for d in json.loads(self._path.read_text()):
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
            tmp.write_text(json.dumps([t.dump() for t in self._tasks.values()]))
            tmp.replace(self._path)
        except OSError:
            log.exception("could not persist tasks")

    # ------------------------------------------------- restart-safe copy in Jira
    def _snapshot(self, t: TaskRecord) -> dict:
        d = t.dump()
        for k in ("history", "artifacts", "status_message"):  # rebuilt from the report on restore
            d.pop(k, None)
        d["v"] = 1
        d["status_text"] = ((t.status_message or {}).get("parts") or [{}])[0].get("text", "")
        d["audit"] = d["audit"][-40:]
        if len(json.dumps(d)) > MAX_SNAPSHOT_BYTES:
            d["audit"], d["precedent"] = d["audit"][-10:], None
        if len(json.dumps(d)) > MAX_SNAPSHOT_BYTES and d.get("report"):
            d["report"] = dict(d["report"], markdown="")
        return d

    def _save_to_jira(self, t: TaskRecord, creds: Optional[Credentials]) -> None:
        """Best effort: a failure here is logged and never changes the task."""
        if not t.issue_key or t.state not in SNAPSHOT_STATES:
            return
        try:
            client = self.client_factory(creds)
            if not client:
                return
            snap = self._snapshot(t)
            if len(json.dumps(snap)) > MAX_SNAPSHOT_BYTES:
                log.warning("task snapshot too large for a Jira issue property; not saved")
                return
            client.set_issue_property(t.issue_key, TASK_PROPERTY, snap)
            self._restore_misses.pop(t.issue_key, None)
        except Exception as e:
            log.warning("could not save the task to its Jira issue: %s", type(e).__name__)
            self._audit(t, "system", "Could not save a restart-safe copy to the Jira issue")

    def restore(self, key: Optional[str], creds: Optional[Credentials]) -> Optional[TaskRecord]:
        """The task for this issue: from memory, else rebuilt from the copy saved on the Jira issue."""
        if not key or not ISSUE_KEY.match(str(key)):
            return None
        t = self.for_issue(key)
        if t or not creds:
            return t
        import time
        if time.time() - self._restore_misses.get(key, 0.0) < RESTORE_MISS_TTL:
            return None
        try:
            client = self.client_factory(creds)
            snap = client.get_issue_property(key, TASK_PROPERTY) if client else None
        except Exception as e:
            log.warning("could not read the saved task from Jira: %s", type(e).__name__)
            return None
        if not snap:
            self._restore_misses[key] = time.time()
            return None
        try:
            t = self._from_snapshot(key, snap)
        except Exception as e:
            log.warning("ignoring an unreadable saved task on %s: %s", key, type(e).__name__)
            self._restore_misses[key] = time.time()
            return None
        with self._lock:
            if (current := self.for_issue(key)):  # another request restored it first
                return current
            self._tasks[t.id] = t
            self._by_issue[key] = t.id
            self._persist()
        log.info("restored task for %s from Jira (state=%s)", key, t.state.value)
        return t

    def _from_snapshot(self, key: str, s: dict) -> TaskRecord:
        if not isinstance(s, dict) or s.get("v") != 1 or s.get("issue_key") != key:
            raise ValueError("snapshot does not belong to this issue")
        state = TaskState(s["state"])
        if state not in SNAPSHOT_STATES:
            raise ValueError("snapshot state cannot be restored")
        tid, ctx = str(s.get("id") or ""), str(s.get("context_id") or "")
        if not (0 < len(tid) <= 64 and 0 < len(ctx) <= 128):
            raise ValueError("bad ids")
        report = DiagnosticReport(**s["report"]) if s.get("report") else None  # validates the stored report
        if state == TaskState.INPUT_REQUIRED and not report:
            raise ValueError("a waiting task needs its report")
        dict_or_none = lambda v: v if isinstance(v, dict) else None
        list_of_dicts = lambda v: [x for x in v if isinstance(x, dict)] if isinstance(v, list) else []
        t = TaskRecord(id=tid, context_id=ctx, state=state, issue_key=key,
                       updated=str(s.get("updated") or now()),
                       project_key=s.get("project_key") if isinstance(s.get("project_key"), str) else None,
                       model_card=dict_or_none(s.get("model_card")), report=report.model_dump() if report else None,
                       precedent=dict_or_none(s.get("precedent")), audit=list_of_dicts(s.get("audit")),
                       decision=s.get("decision") if isinstance(s.get("decision"), str) else None,
                       actions=list_of_dicts(s.get("actions")), source=str(s.get("source") or "a2a"),
                       note=str(s.get("note") or ""))
        meta = None
        if report:
            if report.markdown:
                t.artifacts = [self._report_artifact(report)]
            if state == TaskState.INPUT_REQUIRED:
                meta = self._report_meta(report)
        text = self._prompt(report, t.precedent) if state == TaskState.INPUT_REQUIRED else str(s.get("status_text") or "")
        msg = agent_message(t.id, t.context_id, [text_part(text)])
        if meta:
            msg["metadata"] = meta
        t.status_message, t.history = msg, [msg]
        self._audit(t, "system", "Restored from the Jira issue after a server restart")
        return t

    @staticmethod
    def _report_artifact(report: DiagnosticReport) -> dict:
        return {"artifactId": f"report-{report.report_id}", "name": "ModelAudit diagnostic report",
                "description": "Drift, cohort and SLA analysis", "parts": [text_part(report.markdown)]}

    @staticmethod
    def _report_meta(report: DiagnosticReport) -> dict:
        return {"modelaudit": {"options": [o.id for o in report.options], "healthScore": report.health.score}}

    # -------------------------------------------------------------- helpers
    def _audit(self, t: TaskRecord, actor: str, event: str) -> None:
        t.audit.append({"ts": now(), "actor": actor, "event": event})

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
            self._set(t, TaskState.INPUT_REQUIRED, self._prompt(report, t.precedent), [self._report_artifact(report)],
                      self._report_meta(report))
            self._save_to_jira(t, creds)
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
            t.decision = decision
        self._audit(t, "human", f"{approver} approved “{decision}” via {via}")
        self._set(t, TaskState.WORKING, f"Executing approved option **{decision}**…")
        self._pool.submit(self._execute, t.id, decision, creds, approver)
        return t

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
                self._set(t, TaskState.FAILED, f"Option **{option.title}** was approved but every action failed:\n{summary}")
                return self._save_to_jira(t, creds)
            self._audit(t, "system", "Task completed")
            self._set(t, TaskState.COMPLETED, f"**{option.title}** approved by {approver}.\n\n{summary}")
            self._save_to_jira(t, creds)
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
