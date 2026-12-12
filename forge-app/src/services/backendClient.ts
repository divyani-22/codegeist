import { invokeRemote } from '@forge/api';
import type { BadgeResponse } from '../byline/bylineCore';
import type { ModelEntry } from '../graph/connectorCore';
import type {
  CsvRequest, DiagnosticReport, IssueState, RemediationId, ScenarioInfo, SelfTestResult, FixComparison, SlaThresholds,
} from '../types/diagnostics';

/** Remote key declared in manifest.yml. Forge attaches the Forge Invocation Token (and, with auth enabled, the user token). */
export const REMOTE_KEY = 'modelaudit-agent';

export class BackendError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(path: string, method: 'GET' | 'POST', body?: unknown): Promise<T> {
  const res = await invokeRemote(REMOTE_KEY, {
    path,
    method,
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = '';
    try {
      detail = ((await res.json()) as { detail?: unknown }).detail?.toString() ?? '';
    } catch {
      /* non-JSON error body */
    }
    throw new BackendError(res.status, `ModelAudit agent returned ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  return (await res.json()) as T;
}

const enc = encodeURIComponent;

export interface ModelCardPayload {
  pageId: string;
  title: string;
  url: string;
  sla: SlaThresholds;
}

export const backend = {
  models: () => call<{ models: ModelEntry[] }>('/api/models', 'GET'),
  modelBadge: (name: string) => call<BadgeResponse>(`/api/models/${enc(name)}/badge`, 'GET'),
  verifyFix: (req: unknown) => call<FixComparison>('/api/diagnostics/verify-fix', 'POST', req),
  selfTest: () => call<SelfTestResult>('/api/selftest', 'GET'),
  scenarios: () => call<ScenarioInfo[]>('/api/scenarios', 'GET'),
  scenarioReport: (id: string) => call<DiagnosticReport>(`/api/diagnostics/scenario/${enc(id)}`, 'POST'),
  csvReport: (req: CsvRequest) => call<DiagnosticReport>('/api/diagnostics/csv-json', 'POST', req),
  issueState: (key: string) => call<IssueState>(`/api/issues/${enc(key)}/state`, 'GET'),
  diagnose: (key: string, body: { summary: string; description: string; projectKey?: string; modelCard?: ModelCardPayload | null }) =>
    call<IssueState>(`/api/issues/${enc(key)}/diagnose`, 'POST', body),
  decide: (key: string, decision: RemediationId) =>
    call<IssueState>(`/api/issues/${enc(key)}/decision`, 'POST', { decision }),
};
