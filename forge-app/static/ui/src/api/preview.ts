/** Local preview data layer (never bundled into behaviour inside Jira: only reached when getContext() fails). */
import fixtures from './fixtures/reports.json';
import type {
  AuditEntry, BlastRadiusView, DiagnosticReport, IntegrationStatus, LedgerViewResult, TamperDrillView, IssueState, MonitoredModel, ProjectOverview, RemediationId, SeedResult,
} from '../../../../src/types/diagnostics';

import selftestFixture from './fixtures/selftest.json';
import { IS_REPLAY, shouldCallAgent } from './replay';
import { withAttention } from '../../../../src/services/attention';

const AGENT = (import.meta.env.VITE_AGENT_URL as string | undefined) ?? 'http://localhost:8000';
const reports = fixtures as unknown as Record<string, DiagnosticReport>;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function liveReport(id: string): Promise<DiagnosticReport> {
  try {
    if (!shouldCallAgent(IS_REPLAY)) return reports[id];
    const r = await fetch(`${AGENT}/api/diagnostics/scenario/${id}`, { method: 'POST', signal: AbortSignal.timeout(1500) });
    if (r.ok) return (await r.json()) as DiagnosticReport;
  } catch {
    /* agent not running: use bundled fixtures */
  }
  return reports[id];
}

/** Replay: no agent is contacted, so say so. Local preview: a real health probe, never an assumed "reachable". */
async function agentStatus(): Promise<IntegrationStatus['agent']> {
  if (!shouldCallAgent(IS_REPLAY)) return { reachable: false, detail: 'public replay: no agent is called' };
  try {
    return { reachable: (await fetch(`${AGENT}/health`, { signal: AbortSignal.timeout(1500) })).ok };
  } catch {
    return { reachable: false, detail: 'local agent not running' };
  }
}

function scenarioFor(summary: string): string {
  const s = summary.toLowerCase();
  return s.includes('churn') ? 'churnguard' : s.includes('credit') ? 'creditrank' : 'fraudshield';
}

const TICKETS: Record<string, { summary: string; scenario: string }> = {
  'ML-1': { summary: '[ML-ALERT] FraudShield v2.4 precision dropped 9.2% post-release', scenario: 'fraudshield' },
  'ML-2': { summary: '[ML-DRIFT] ChurnGuard v1.8 revenue forecast diverging in APAC region', scenario: 'churnguard' },
  'ML-3': { summary: '[ML-CHECK] CreditRank v3.1 weekly automated health verification', scenario: 'creditrank' },
};

interface Sim { state: IssueState['state']; report: DiagnosticReport | null; audit: AuditEntry[]; decision: RemediationId | null; message: string }
const sims: Record<string, Sim> = {};
let seeded = new URLSearchParams(location.search).get('seeded') === '1';
const incidentsOpened = new Set<string>();
const ts = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');

function snapshot(key: string): IssueState {
  const s = sims[key];
  return {
    issueKey: key, taskId: s ? 'preview-task' : null, state: s?.state ?? 'none', message: s?.message,
    report: s?.report ?? null, audit: s?.audit ?? [], decision: s?.decision ?? null,
    actions: s?.state === 'completed' && s.report
      ? [
          ...(s.report.options.find((o) => o.id === s.decision)?.subtasks ?? []).map((t) => ({ action: `Create subtask “${t}”`, ok: true, detail: 'ML-' + (100 + Math.floor(Math.random() * 90)), skipped: false })),
          { action: 'Append Confluence Model Card changelog', ok: true, detail: '', skipped: false },
        ]
      : [],
    precedent: s?.report ? {
      model: s.report.model_name,
      headline: `2 earlier incidents mention ${s.report.model_name}. Most recent recorded decision: rollback on ML-0 (Done). The next incident on this model, this incident, was opened 284 days later.`,
      incidents: [
        { key: 'ML-0', summary: `${s.report.model_name} ${s.report.sla.previous_stable_version} precision dip after feature store migration`, status: 'Done', done: true, decision: 'rollback', created: '2026-03-02', next: { key: 'this incident', days: 284, isThis: true } },
        { key: 'ML-9', summary: `${s.report.model_name} latency alert`, status: 'To Do', done: false, decision: null, created: '2026-02-11' },
      ],
      pages: [{ title: `Postmortem: ${s.report.model_name} March incident`, url: '#' }], byDecision: { rollback: ['ML-0'] },
    } : null,
    modelCard: { pageId: '4242', title: `Model Card: ${s?.report?.model_name ?? ''} ${s?.report?.model_version ?? ''}`, url: '#' },
  };
}

async function sha(text: string): Promise<string> {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Real SHA-256 chain over the simulated events so the preview exercises the same display code. */
async function previewLedger(issueKey: string): Promise<LedgerViewResult> {
  const s = sims[issueKey];
  const types = ['DIAGNOSTIC_RUN', 'SLA_BREACH_DETECTED', 'HUMAN_APPROVAL_REQUESTED', ...(s?.decision ? ['REMEDIATION_APPROVED', 'SUBTASKS_CREATED', 'CONFLUENCE_UPDATED'] : [])];
  const entries = [];
  let prev = '0'.repeat(64);
  for (const [i, t] of (s?.report ? types : []).entries()) {
    const timestamp = ts();
    const payloadHash = await sha(`${issueKey}:${t}`);
    const actor = t === 'REMEDIATION_APPROVED' ? 'Jira user (issue panel)' : 'ModelAudit';
    const entryHash = await sha([i, timestamp, issueKey, actor, t, payloadHash, prev].join('|'));
    entries.push({ index: i, timestamp, issueKey, actor, eventType: t, payloadHash, prevHash: prev, entryHash });
    prev = entryHash;
  }
  return { entries, verification: { valid: true, entryCount: entries.length, headHash: prev, verifiedAt: new Date().toISOString() } };
}

export async function previewInvoke<T>(name: string, payload: Record<string, unknown>): Promise<T> {
  await wait(250);
  const key = 'ML-1';
  switch (name) {
    case 'panel.getState':
      return snapshot(new URLSearchParams(location.search).get('issue') ?? key) as T;
    case 'panel.diagnose': {
      const k = new URLSearchParams(location.search).get('issue') ?? key;
      const t = TICKETS[k] ?? TICKETS['ML-1'];
      const report = await liveReport(scenarioFor(t.summary));
      sims[k] = { state: 'working', report: null, audit: [{ ts: ts(), actor: 'system', event: `Task received for ${k}` }], decision: null, message: 'ModelAudit is analysing…' };
      setTimeout(() => {
        const s = sims[k];
        s.audit.push({ ts: ts(), actor: 'agent', event: `SLA thresholds from Confluence “Model Card: ${report.model_name} ${report.model_version}”` },
          { ts: ts(), actor: 'agent', event: `Diagnostics complete: health ${report.health.score}/100, ${report.sla_breaches} SLA breach(es)` },
          { ts: ts(), actor: 'agent', event: 'Awaiting human decision' });
        s.report = report; s.state = 'input-required'; s.message = report.headline;
      }, 2200);
      return snapshot(k) as T;
    }
    case 'panel.decide': {
      const k = new URLSearchParams(location.search).get('issue') ?? key;
      const s = sims[k];
      const d = payload.decision as RemediationId;
      s.decision = d; s.state = 'working'; s.audit.push({ ts: ts(), actor: 'human', event: `You approved “${d}” via issue panel` });
      setTimeout(() => { s.state = 'completed'; s.audit.push({ ts: ts(), actor: 'agent', event: 'Subtasks, label and Model Card changelog applied' }, { ts: ts(), actor: 'system', event: 'Task completed' }); }, 1800);
      return snapshot(k) as T;
    }
    case 'project.overview': {
      const models: MonitoredModel[] = [];
      if (seeded) {
        for (const id of Object.keys(reports)) {
          const live = await liveReport(id);
          const tk = Object.entries(TICKETS).find(([, v]) => v.scenario === id)!;
          models.push({
            pageId: id, title: `Model Card: ${live.model_name} ${live.model_version}`, url: '#', modelName: live.model_name,
            modelVersion: live.model_version, sla: live.sla, scenarioId: id, healthScore: live.health.score, severity: live.severity,
            lastCheck: live.generated_at, slaBreaches: live.sla_breaches,
            // Sample: ChurnGuard has no open ticket until the visitor opens one, to show the unwatched-breach flow.
            openIssues: id === 'churnguard' && !incidentsOpened.has(id) ? [] : [{ key: id === 'churnguard' ? 'ML-20' : tk[0], summary: id === 'churnguard' ? '[ML-ALERT] ChurnGuard v1.8 breaches its Model Card SLA' : tk[1].summary, url: `?issue=${tk[0]}` }],
          });
        }
      }
      const scored = models.filter((m) => m.healthScore !== null);
      const att = withAttention(models);
      return {
        models: att.models, seeded,
        summary: {
          unwatchedBreaches: att.unwatchedBreaches,
          monitored: models.length, activeBreaches: models.reduce((n, m) => n + (m.slaBreaches ?? 0), 0),
          openDriftTickets: models.reduce((n, m) => n + m.openIssues.length, 0),
          meanHealth: scored.length ? Math.round(scored.reduce((n, m) => n + (m.healthScore ?? 0), 0) / scored.length) : null,
        },
      } as ProjectOverview as T;
    }
    case 'ledger.view':
      return (await previewLedger(new URLSearchParams(location.search).get('issue') ?? key)) as T;
    case 'ledger.drill': {
      // Same idea as the server drill: edit one entry on an in-memory copy and re-hash it; the stored hash no longer matches.
      const led = await previewLedger(new URLSearchParams(location.search).get('issue') ?? key);
      if (!led.entries.length) return { ran: false, detected: false, originalValid: true } as TamperDrillView as T;
      const at = Math.floor(led.entries.length / 2);
      const e = led.entries[at];
      const rehash = await sha([e.index, e.timestamp, e.issueKey, `${e.actor} (edited)`, e.eventType, e.payloadHash, e.prevHash].join('|'));
      return { ran: true, tamperedIndex: at, detected: rehash !== e.entryHash, brokenAt: at, reason: 'entry content does not match its hash', originalValid: true } as TamperDrillView as T;
    }
    case 'twg.blastRadius':
      return {
        source: 'jira-fallback', owningTeams: payload.owner ? [{ name: String(payload.owner), memberCount: null }] : [],
        recommendedReviewers: [{ accountId: 'preview', displayName: 'Preview Engineer', reason: 'Assignee of this incident' }],
        twgConnectivity: { reachable: false, detail: 'preview mode: Teamwork Graph is not called' },
      } as BlastRadiusView as T;
    case 'integrations.status':
      return {
        agent: await agentStatus(), twg: { reachable: false, detail: 'preview mode: Teamwork Graph is not called' },
        ledger: { entries: Object.keys(sims).length * 4, issues: Object.keys(sims).length, allValid: true },
      } as IntegrationStatus as T;
    case 'project.openIncident': {
      incidentsOpened.add(String(payload.pageId ?? ''));
      return { key: 'ML-20', url: '?issue=ML-20', created: true } as T;
    }
    case 'fleet.overview':
      return (await previewInvoke<ProjectOverview>('project.overview', {})) as T;
    case 'project.seed': {
      await wait(900);
      const created = !seeded;
      seeded = true;
      return {
        created, notes: [],
        modelCards: Object.values(reports).map((r) => ({ title: `Model Card: ${r.model_name} ${r.model_version}`, url: '#' })),
        issues: Object.entries(TICKETS).map(([k, v]) => ({ key: k, summary: v.summary, url: `?issue=${k}`, modelCardUrl: '#', scenario: v.scenario })),
      } as SeedResult as T;
    }
    case 'project.verifyFix': {
      if (shouldCallAgent(IS_REPLAY)) {
        try {
          const r = await fetch(`${AGENT}/api/diagnostics/verify-fix`, {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(30000),
          });
          if (r.ok) return (await r.json()) as T;
          throw new Error(((await r.json()) as { detail?: string }).detail ?? `Agent returned ${r.status}`);
        } catch (e) {
          if (e instanceof TypeError || e instanceof DOMException) throw new Error('Verifying a fix needs the local agent: run `npm run dev:agent` (see README).');
          throw e;
        }
      }
      throw new Error('Verifying a fix is not available in the public replay. Run ModelAudit locally or install it in Jira (see README).');
    }
    case 'project.selftest': {
      try {
        if (shouldCallAgent(IS_REPLAY)) {
          const r = await fetch(`${AGENT}/api/selftest`, { signal: AbortSignal.timeout(20000) });
          if (r.ok) return (await r.json()) as T;
        }
      } catch { /* agent not running: show the recorded benchmark */ }
      return selftestFixture as unknown as T;
    }
    case 'project.scenarioReport':
      return (await liveReport(String(payload.id))) as T;
    case 'project.csvReport': {
      if (!shouldCallAgent(IS_REPLAY)) throw new Error('CSV analysis is not available in the public replay. Run ModelAudit locally or install it in Jira (see README).');
      try {
        const r = await fetch(`${AGENT}/api/diagnostics/csv-json`, {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(20000),
        });
        if (r.ok) return (await r.json()) as T;
        throw new Error(((await r.json()) as { detail?: string }).detail ?? `Agent returned ${r.status}`);
      } catch (e) {
        if (e instanceof TypeError || (e instanceof DOMException)) throw new Error('CSV analysis needs the local agent: run `npm run dev:agent` (see README).');
        throw e;
      }
    }
    default:
      throw new Error(`Unknown resolver ${name}`);
  }
}
