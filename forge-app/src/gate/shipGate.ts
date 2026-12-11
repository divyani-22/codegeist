/** "May this model ship?" for CI. Pure decision logic plus a web-trigger handler with injected dependencies. */

export interface GateInput {
  report: { severity?: string; health?: { score?: number }; model_name?: string; model_version?: string; root_cause_short?: string; sla_checks?: { name: string; passed: boolean }[] } | null;
  ledger: { valid: boolean; entryCount?: number; brokenAt?: number };
}

export interface GateDecision {
  decision: 'ship' | 'block';
  reason: string;
  severity?: string;
  healthScore?: number | null;
  failedChecks?: string[];
  ledgerIntact?: boolean;
}

/** Ship only when the latest diagnosis is healthy and the audit trail is intact. Anything else blocks. */
export function shipDecision({ report, ledger }: GateInput): GateDecision {
  if (!report) return { decision: 'block', reason: 'No diagnostics have been run for this issue yet.' };
  const failedChecks = (report.sla_checks ?? []).filter((c) => !c.passed).map((c) => c.name);
  const base = { severity: report.severity, healthScore: report.health?.score ?? null, failedChecks, ledgerIntact: ledger.valid };
  if (!ledger.valid) return { decision: 'block', reason: `Audit ledger failed verification at entry ${ledger.brokenAt ?? '?'}.`, ...base };
  if (report.severity !== 'healthy') return { decision: 'block', reason: report.root_cause_short ?? `Model is ${report.severity}.`, ...base };
  return { decision: 'ship', reason: 'Latest diagnosis is healthy and the audit ledger is intact.', ...base };
}

export interface GateDeps {
  state(issueKey: string): Promise<{ report: GateInput['report'] }>;
  ledger(issueKey: string): Promise<GateInput['ledger']>;
}

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
const reply = (statusCode: number, body: unknown) => ({
  statusCode,
  headers: { 'Content-Type': ['application/json'] } as Record<string, string[]>,
  body: JSON.stringify(body),
});

/** Forge web-trigger request: GET <trigger-url>?issue=MI-3. 200 ship, 409 block, 400 bad request, 502 could not decide. */
export async function handleGate(req: { queryParameters?: Record<string, string[] | undefined> }, deps: GateDeps) {
  const issue = (req.queryParameters?.issue?.[0] ?? '').trim().toUpperCase();
  if (!ISSUE_KEY.test(issue)) return reply(400, { decision: 'block', reason: 'Pass ?issue=<KEY>, for example ?issue=MI-3.' });
  try {
    const [st, ledger] = await Promise.all([deps.state(issue), deps.ledger(issue)]);
    const d = shipDecision({ report: st.report, ledger });
    return reply(d.decision === 'ship' ? 200 : 409, { issue, ...d });
  } catch {
    return reply(502, { issue, decision: 'block', reason: 'ModelAudit could not complete the check; failing closed.' });
  }
}
