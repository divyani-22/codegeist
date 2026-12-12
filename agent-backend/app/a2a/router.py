"""A2A 1.0 JSON-RPC dispatcher (SendMessage / GetTask / CancelTask; legacy method names accepted)."""
from __future__ import annotations

import logging
from typing import Any, Optional

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse

from ..atlassian.client import Credentials, approver_name
from ..config import Settings, get_settings
from ..auth.fit_verifier import FitClaims, require_fit
from .models import (
    INVALID_PARAMS, INVALID_REQUEST, METHOD_ALIASES, METHOD_NOT_FOUND, PARSE_ERROR, PUSH_UNSUPPORTED,
    UNSUPPORTED_OPERATION, JsonRpcRequest, RpcError,
)
from .orchestrator import Orchestrator
from .models import TaskState

log = logging.getLogger("modelaudit.rpc")
router = APIRouter()


def get_orchestrator(request: Request) -> Orchestrator:
    return request.app.state.orchestrator


def _atlassian_base(url: object) -> Optional[str]:
    """FIT-signed apiBaseUrl is trusted, but still only accept https URLs on atlassian.com / atlassian.net."""
    from urllib.parse import urlparse
    from .push_notifier import ATLASSIAN_SUFFIXES, host_matches
    if not isinstance(url, str):
        return None
    u = urlparse(url)
    return url if u.scheme == "https" and host_matches(u.hostname or "", ATLASSIAN_SUFFIXES) else None


_UUID = r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"


def resolve_cloud_id(claims: FitClaims) -> Optional[str]:
    """The site id from the signed FIT: context.cloudId, else an ARI/URL inside the verified claims
    (never from the request body)."""
    import re
    if claims.cloud_id:
        return str(claims.cloud_id).rsplit("/", 1)[-1]
    app = claims.raw.get("app")
    for text in ([app.get("apiBaseUrl")] if isinstance(app, dict) else []) + [str(v) for v in claims.context.values()]:
        m = re.search(r"/ex/(?:jira|confluence)/(" + _UUID + ")", str(text)) or re.search(r"ari:cloud:[a-z-]+::(?:site|workspace)/(" + _UUID + ")", str(text))
        if m:
            return m.group(1)
    return None


def creds_from(request: Request, claims: FitClaims) -> Optional[Credentials]:
    """Forge forwards OAuth tokens as x-forge-oauth-user / x-forge-oauth-system (manifest remotes[].auth).
    Prefer the user's token so writes carry that person's permissions; fall back to the app token.
    The cloud id (and so every API base URL) comes from the signed FIT, never from the request body."""
    user_tok = request.headers.get("x-forge-oauth-user")
    system_tok = request.headers.get("x-forge-oauth-system")
    token = user_tok or system_tok
    cloud = resolve_cloud_id(claims)
    if not token or not cloud:
        return None
    app = claims.raw.get("app")
    base = _atlassian_base(app.get("apiBaseUrl") if isinstance(app, dict) else None)
    return Credentials(token=token, cloud_id=cloud.rsplit("/", 1)[-1], jira_base=base,
                       push_tokens=tuple(t for t in (system_tok, user_tok) if t))


def _push_cfg(params: dict) -> Optional[dict]:
    cfg = params.get("configuration") or {}
    return cfg.get("taskPushNotificationConfig") or cfg.get("pushNotificationConfig") or None


def _ok(rid: Any, result: Any) -> dict:
    return {"jsonrpc": "2.0", "id": rid, "result": result}


def _err(rid: Any, code: int, message: str, data: Any = None) -> dict:
    e: dict = {"code": code, "message": message}
    if data is not None:
        e["data"] = data
    return {"jsonrpc": "2.0", "id": rid, "error": e}


def _issue_key(orch: Orchestrator, msg: dict, creds: Optional[Credentials]) -> Optional[str]:
    """The Jira issue a message is about: its key, or its numeric id resolved through Jira."""
    from .models import find_issue_id, find_issue_key, message_data
    ctx = message_data(msg).get("jira")
    key = (ctx.get("issueKey") if isinstance(ctx, dict) else None) or find_issue_key(msg)
    if not key and creds and (iid := find_issue_id(msg)):
        try:
            client = orch.client_factory(creds)
            key = client.issue_key_for_id(iid) if client else None
        except Exception:
            log.warning("could not resolve issue id to a key")
    return key if isinstance(key, str) else None


def handle(orch: Orchestrator, req: JsonRpcRequest, creds: Optional[Credentials], claims: FitClaims) -> dict:
    kind = METHOD_ALIASES.get(req.method)
    if kind is None:
        raise RpcError(METHOD_NOT_FOUND, f"method not found: {req.method}")
    p = req.params
    approver = "a Jira user"  # replaced by the display name below; the raw account id is not shown to people
    if kind == "send":
        if creds:  # resolve the human's display name only when a decision may be recorded (not on every GetTask poll)
            try:
                client = orch.client_factory(creds)
                approver = approver_name(client, claims.principal) if client else approver
            except Exception:
                pass
        msg = p.get("message")
        if not isinstance(msg, dict) or not isinstance(msg.get("parts"), list) or not msg["parts"]:
            raise RpcError(INVALID_PARAMS, "params.message with at least one part is required")
        existing = orch._tasks.get(msg.get("taskId")) if msg.get("taskId") else None
        if msg.get("taskId") and not existing:
            # Unknown task id: after a restart, rebuild it from the copy saved on its Jira issue, if the message
            # names the issue. Otherwise raise TaskNotFound as before.
            restored = orch.restore(_issue_key(orch, msg, creds), creds)
            if restored and restored.id == msg["taskId"]:
                existing = restored
            else:
                orch.get(msg["taskId"])  # raises TaskNotFound
        if not existing and msg.get("contextId"):  # follow-up in the same conversation without taskId
            existing = next((t for t in orch._tasks.values()
                             if t.context_id == msg["contextId"] and t.state == TaskState.INPUT_REQUIRED), None)
        if not existing and not msg.get("taskId"):
            # Jira may send the user's reply as a brand-new message with no task or context id. If it reads as a
            # decision, resume the waiting task for the same issue (or the most recent one waiting for input).
            from .models import find_issue_key, message_data, message_text
            from .remediation import parse_decision
            if parse_decision(message_text(msg), message_data(msg)):
                key = _issue_key(orch, msg, creds)
                if key:
                    orch.restore(key, creds)  # the waiting task may only be on the Jira issue after a restart
                waiting = [t for t in orch._tasks.values()
                           if t.state == TaskState.INPUT_REQUIRED and (not key or t.issue_key == key)]
                if waiting:
                    existing = max(waiting, key=lambda t: t.updated)
        log.info("send: taskId=%s contextId=%s resumes_waiting_task=%s", bool(msg.get("taskId")),
                 bool(msg.get("contextId")), bool(existing))
        if existing:
            if claims.push_tokens:
                existing.push_bearer = claims.push_tokens
            return {"task": orch.respond(existing, msg, creds, approver).wire()}
        return {"task": orch.submit(msg, creds, _push_cfg(p), approver, push_tokens=claims.push_tokens).wire()}
    if kind == "get":
        return orch.get(str(p.get("id", ""))).wire()
    if kind == "cancel":
        return orch.cancel(str(p.get("id", ""))).wire()
    if kind == "push_set":
        cfg = p.get("taskPushNotificationConfig") or p.get("pushNotificationConfig") or p
        orch.set_push(str(p.get("taskId") or p.get("id", "")), cfg)
        return {"taskId": p.get("taskId") or p.get("id"), "pushNotificationConfig": {"url": cfg.get("url")}}
    raise RpcError(UNSUPPORTED_OPERATION, "streaming is not enabled; use SendMessage and poll GetTask or register push notifications")


@router.post("/a2a/json-rpc")
async def json_rpc(request: Request, claims: FitClaims = Depends(require_fit),
                   orch: Orchestrator = Depends(get_orchestrator), settings: Settings = Depends(get_settings)):
    sys_tok, user_tok = request.headers.get("x-forge-oauth-system"), request.headers.get("x-forge-oauth-user")
    toks = [t for t in (sys_tok, user_tok) if t]
    auth_h = request.headers.get("authorization", "")
    if settings.push_fit_fallback and auth_h.lower().startswith("bearer "):
        toks.append(auth_h[7:].strip())  # last resort, see Settings.push_fit_fallback
    claims.push_tokens = tuple(toks)
    app_claim = claims.raw.get("app")
    log.info("forge tokens received: system=%s user=%s cloud_resolved=%s fit_keys=%s context_keys=%s app_keys=%s",
             bool(sys_tok), bool(user_tok), bool(resolve_cloud_id(claims)), sorted(claims.raw.keys()),
             sorted(claims.context.keys()), sorted(app_claim.keys()) if isinstance(app_claim, dict) else None)
    try:
        body = await request.json()
    except Exception:
        return JSONResponse(_err(None, PARSE_ERROR, "parse error"))
    if not isinstance(body, dict) or "method" not in body:
        return JSONResponse(_err(body.get("id") if isinstance(body, dict) else None, INVALID_REQUEST, "invalid request"))
    rid = body.get("id")
    try:
        req = JsonRpcRequest(**body)
        from starlette.concurrency import run_in_threadpool
        result = await run_in_threadpool(handle, orch, req, creds_from(request, claims), claims)
        return JSONResponse(_ok(rid, result))
    except RpcError as e:
        return JSONResponse(_err(rid, e.code, e.message, e.data))
    except Exception:
        log.exception("unhandled rpc error")
        return JSONResponse(_err(rid, -32603, "internal error"))
