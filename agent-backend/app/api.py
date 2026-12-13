"""REST endpoints used by the Forge app (Custom UI via resolver -> invokeRemote). All require a FIT."""
from __future__ import annotations

import asyncio
from dataclasses import asdict
from typing import Optional

import pandas as pd
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from .a2a.models import RpcError, data_part, text_part
from .a2a.orchestrator import Orchestrator
from .a2a.router import creds_from, get_orchestrator
from .atlassian.client import approver_name
from .atlassian.client import ISSUE_KEY
from .auth.fit_verifier import FitClaims, require_fit
from .datasets.scenarios import SCENARIOS, find_version, load_scenario_data
from .ml.badge import build_property
from .ml.csvio import read_csv_text
from .ml.pipeline import run_diagnostics
from .ml.schemas import SlaThresholds

api = APIRouter(prefix="/api")
MAX_CSV_BYTES = 8 * 1024 * 1024


class DiagnoseBody(BaseModel):
    summary: str = ""
    description: str = ""
    projectKey: Optional[str] = None
    modelCard: Optional[dict] = None


class DecisionBody(BaseModel):
    decision: str = Field(pattern="^(rollback|patch_retrain|monitor)$")


def _key(key: str) -> str:
    if not ISSUE_KEY.match(key):
        raise HTTPException(400, "invalid issue key")
    return key


def _state(orch: Orchestrator, key: str) -> dict:
    t = orch.for_issue(key)
    if not t:
        return {"issueKey": key, "taskId": None, "state": "none", "report": None, "audit": [], "actions": []}
    return {"issueKey": key, "taskId": t.id, "state": t.state.value,
            "message": (t.status_message or {}).get("parts", [{}])[0].get("text", ""),
            "report": t.report, "audit": t.audit, "actions": t.actions, "decision": t.decision,
            "modelCard": t.model_card, "precedent": t.precedent, "updated": t.updated}


@api.get("/scenarios")
def scenarios(_: FitClaims = Depends(require_fit)):
    return [{"id": s.id, "modelName": s.model_name, "modelVersion": s.model_version, "description": s.description,
             "sla": s.sla.model_dump()} for s in SCENARIOS.values()]


@api.get("/selftest")
async def selftest(trials: int = 3, _: FitClaims = Depends(require_fit)):
    """Detector self-test: plants known faults in synthetic data and reports what the engine actually catches."""
    import time

    from benchmarks.engine_benchmark import run as run_benchmark

    n = max(1, min(trials, 5))  # capped: this runs the real engine and must stay cheap on a free tier
    t0 = time.perf_counter()
    result = await asyncio.to_thread(run_benchmark, n)
    result["seconds"] = round(time.perf_counter() - t0, 2)
    return result


@api.post("/diagnostics/scenario/{scenario_id}")
async def scenario_report(scenario_id: str, _: FitClaims = Depends(require_fit)):
    sc = SCENARIOS.get(scenario_id)
    if not sc:
        raise HTTPException(404, "unknown scenario")

    def run():
        ref, prod = load_scenario_data(sc.id)
        return run_diagnostics(ref, prod, sc.model_name, sc.model_version, sc.sla, sc.features, sc.slice_columns, sc.id)
    return await run_in_threadpool(run)


async def _read_csv(f: UploadFile) -> pd.DataFrame:
    raw = await f.read(MAX_CSV_BYTES + 1)
    if len(raw) > MAX_CSV_BYTES:
        raise HTTPException(413, f"{f.filename}: file larger than {MAX_CSV_BYTES // (1024 * 1024)} MB")
    try:
        df = read_csv_text(raw)
    except Exception:
        raise HTTPException(400, f"{f.filename}: not a readable CSV")
    if df.empty or len(df.columns) > 200:
        raise HTTPException(400, f"{f.filename}: empty or too many columns")
    return df


@api.post("/diagnostics/csv")
async def csv_report(reference: UploadFile = File(...), production: UploadFile = File(...),
                     model_name: str = Form("Uploaded model"), model_version: str = Form("custom"),
                     min_precision: float = Form(0.90), max_psi: float = Form(0.20), max_null_rate: float = Form(0.02),
                     _: FitClaims = Depends(require_fit)):
    ref, prod = await _read_csv(reference), await _read_csv(production)
    sla = SlaThresholds(min_precision=min_precision, max_psi=max_psi, max_null_rate=max_null_rate)
    try:
        return await run_in_threadpool(run_diagnostics, ref, prod, model_name[:80], model_version[:20], sla)
    except ValueError as e:
        raise HTTPException(400, str(e))


class CsvJson(BaseModel):
    reference: str = Field(max_length=MAX_CSV_BYTES)
    production: str = Field(max_length=MAX_CSV_BYTES)
    model_name: str = Field("Uploaded model", max_length=80)
    model_version: str = Field("custom", max_length=20)
    min_precision: float = Field(0.90, ge=0, le=1)
    max_psi: float = Field(0.20, ge=0)
    max_null_rate: float = Field(0.02, ge=0, le=1)


@api.post("/diagnostics/csv-json")
async def csv_json_report(body: CsvJson, _: FitClaims = Depends(require_fit)):
    """Same as /diagnostics/csv but takes CSV text in JSON (used by the Forge resolver)."""
    try:
        ref, prod = read_csv_text(body.reference), read_csv_text(body.production)
    except Exception:
        raise HTTPException(400, "could not parse CSV")
    if ref.empty or prod.empty or len(ref.columns) > 200:
        raise HTTPException(400, "empty or too wide CSV")
    sla = SlaThresholds(min_precision=body.min_precision, max_psi=body.max_psi, max_null_rate=body.max_null_rate)
    try:
        return await run_in_threadpool(run_diagnostics, ref, prod, body.model_name, body.model_version, sla)
    except ValueError as e:
        raise HTTPException(400, str(e))


class VerifyFixBody(BaseModel):
    reference: str = Field(max_length=MAX_CSV_BYTES)
    production_before: str = Field(max_length=MAX_CSV_BYTES)
    production_after: str = Field(max_length=MAX_CSV_BYTES)
    model_name: str = Field("Uploaded model", max_length=80)
    model_version: str = Field("custom", max_length=20)
    min_precision: float = Field(0.90, ge=0, le=1)
    max_psi: float = Field(0.20, ge=0)
    max_null_rate: float = Field(0.02, ge=0, le=1)


@api.post("/diagnostics/verify-fix")
async def verify_fix(body: VerifyFixBody, _: FitClaims = Depends(require_fit)):
    """Runs the same reference and thresholds against production data from before and after a fix and compares them."""
    from .ml.verify_fix import compare_runs

    try:
        ref = read_csv_text(body.reference)
        before = read_csv_text(body.production_before)
        after = read_csv_text(body.production_after)
    except Exception:
        raise HTTPException(400, "could not parse CSV")
    if ref.empty or before.empty or after.empty or len(ref.columns) > 200:
        raise HTTPException(400, "empty or too wide CSV")
    sla = SlaThresholds(min_precision=body.min_precision, max_psi=body.max_psi, max_null_rate=body.max_null_rate)

    def run():
        return compare_runs(run_diagnostics(ref, before, body.model_name, body.model_version, sla),
                            run_diagnostics(ref, after, body.model_name, body.model_version, sla))

    try:
        return asdict(await run_in_threadpool(run))
    except ValueError as e:
        raise HTTPException(400, str(e))


@api.get("/issues/{key}/state")
def issue_state(key: str, _: FitClaims = Depends(require_fit), orch: Orchestrator = Depends(get_orchestrator)):
    return _state(orch, _key(key))


@api.get("/models")
def list_models(_: FitClaims = Depends(require_fit), orch: Orchestrator = Depends(get_orchestrator)):
    """One latest entry per monitored model, in the issue-property shape (feeds the Teamwork Graph connector)."""
    return {"models": [{"issueKey": t.issue_key, "property": build_property(t.report, t.state.value, t.decision)}
                       for t in orch.latest_per_model()[:200]]}


@api.get("/models/{name}/badge")
def model_badge(name: str, _: FitClaims = Depends(require_fit), orch: Orchestrator = Depends(get_orchestrator)):
    """Latest analysed incident for a model, in the same flat shape as the Jira issue property (feeds the Confluence byline)."""
    t = orch.latest_for_model(name[:80])
    if not t:
        return {"found": False}
    return {"found": True, "issueKey": t.issue_key, "property": build_property(t.report, t.state.value, t.decision)}


@api.post("/issues/{key}/diagnose")
def diagnose(key: str, body: DiagnoseBody, request: Request, claims: FitClaims = Depends(require_fit),
             orch: Orchestrator = Depends(get_orchestrator)):
    jira = {"issueKey": _key(key), "summary": body.summary, "description": body.description,
            "projectKey": body.projectKey, "modelCard": body.modelCard}
    msg = {"messageId": "panel", "role": "ROLE_USER",
           "parts": [{"text": f"{body.summary}\n{body.description}"}, data_part({"jira": jira})]}
    try:
        orch.submit(msg, creds_from(request, claims), None, claims.principal or "unknown user", source="panel")
    except RpcError as e:
        raise HTTPException(400, e.message)
    return _state(orch, key)


@api.post("/issues/{key}/decision")
def decision(key: str, body: DecisionBody, request: Request, claims: FitClaims = Depends(require_fit),
             orch: Orchestrator = Depends(get_orchestrator)):
    t = orch.for_issue(_key(key))
    if not t:
        raise HTTPException(404, "no analysis for this issue")
    creds = creds_from(request, claims)
    approver = "a Jira user"  # never show the raw account id
    if creds:
        try:
            approver = approver_name(orch.client_factory(creds), claims.principal)
        except Exception:
            pass
    try:
        orch.decide(t.id, body.decision, creds, approver, via="issue panel")
    except RpcError as e:
        raise HTTPException(409, e.message)
    return _state(orch, key)
