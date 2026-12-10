/** Local preview data layer (never bundled into behaviour inside Jira: only reached when getContext() fails). */
import fixtures from './fixtures/reports.json';
import type {
  AuditEntry, DiagnosticReport, IssueState, MonitoredModel, ProjectOverview, RemediationId, SeedResult,
} from '../../../../src/types/diagnostics';

const AGENT = (import.meta.env.VITE_AGENT_URL as string | undefined) ?? 'http://localhost:8000';
const reports = fixtures as unknown as Record<string, DiagnosticReport>;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function liveReport(id: string): Promise<DiagnosticReport> {
  try {
    const r = await fetch(`${AGENT}/api/diagnostics/scenario/${id}`, { method: 'POST', signal: AbortSignal.timeout(1500) });
    if (r.ok) return (await r.json()) as DiagnosticReport;
  } catch {
    /* agent not running: use bundled fixtures */
  }
  return reports[id];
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
let seeded = false;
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
    modelCard: { pageId: '4242', title: `Model Card: ${s?.report?.model_name ?? ''} ${s?.report?.model_version ?? ''}`, url: '#' },
  };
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
            openIssues: [{ key: tk[0], summary: tk[1].summary, url: `?issue=${tk[0]}` }],
          });
        }
      }
      const scored = models.filter((m) => m.healthScore !== null);
      return {
        models, seeded,
        summary: {
          monitored: models.length, activeBreaches: models.reduce((n, m) => n + (m.slaBreaches ?? 0), 0),
          openDriftTickets: models.reduce((n, m) => n + m.openIssues.length, 0),
          meanHealth: scored.length ? Math.round(scored.reduce((n, m) => n + (m.healthScore ?? 0), 0) / scored.length) : null,
        },
      } as ProjectOverview as T;
    }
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
    case 'project.scenarioReport':
      return (await liveReport(String(payload.id))) as T;
    case 'project.csvReport': {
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
