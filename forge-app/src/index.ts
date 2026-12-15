import Resolver from '@forge/resolver';
import { kvs } from '@forge/kvs';
import { publish } from '@forge/realtime';
import { notifyStateChange } from './realtime/notify';
import { parseVerifyFixRequest } from './services/verifyFixRequest';
import { backend, BackendError, type ModelCardPayload } from './services/backendClient';
import { addRemoteLink, adfDoc, createIssue, getIssue, findOpenIssuesForModel, listProjectIssueKeys, pickIssueTypeId } from './services/jiraService';
import { incidentDraft, summaryWithAttention, withAttention } from './services/attention';
import { matchCard, searchModelCards, type ModelCardPage } from './services/confluenceService';
import { ledgerDrill, ledgerView, recordFromState } from './services/auditLedgerService';
import { getOrganizationalBlastRadius, twgConnectivity } from './services/teamworkGraphService';
import { getSeedRecord, seedDemoWorkspace } from './services/seederService';
import type {
  OpenIncidentResult,
  CsvRequest, DiagnosticReport, IssueState, MonitoredModel, ProjectOverview, RemediationId, SeedResult, SelfTestResult, FixComparison,
} from './types/diagnostics';

const resolver = new Resolver();

/** Identity and location always come from Forge's trusted context, never from the UI payload. */
function ctx(req: { context: Record<string, any> }) {
  const ext = req.context.extension ?? {};
  return {
    issueKey: ext.issue?.key as string | undefined,
    projectKey: ext.project?.key as string | undefined,
    siteUrl: (req.context.siteUrl ?? '') as string,
  };
}

function need<T>(v: T | undefined, what: string): T {
  if (v === undefined || v === null || v === '') throw new Error(`${what} is not available in this context`);
  return v;
}

function friendly(e: unknown): never {
  if (e instanceof BackendError) throw new Error(e.message);
  throw e instanceof Error ? e : new Error('Unexpected error');
}

const toPayload = (c: ModelCardPage): ModelCardPayload => ({ pageId: c.pageId, title: c.title, url: c.url, sla: c.sla });

/** The ledger is a side record: a ledger failure must never block the panel. */
async function recorded(st: IssueState, actor: string, siteUrl: string): Promise<IssueState> {
  await recordFromState(st, actor).catch(() => undefined);
  const base = siteUrl.replace(/\/$/, '');
  if (st.precedent) st.precedent.incidents = st.precedent.incidents.map((i) => ({ ...i, url: `${base}/browse/${i.key}` }));
  return st;
}

// ------------------------------------------------------------------ Issue panel
resolver.define('panel.getState', async (req): Promise<IssueState> => {
  const { issueKey, siteUrl } = ctx(req);
  try {
    return await recorded(await backend.issueState(need(issueKey, 'Issue')), 'ModelAudit', siteUrl);
  } catch (e) {
    return friendly(e);
  }
});

resolver.define('panel.diagnose', async (req): Promise<IssueState> => {
  const { issueKey, projectKey, siteUrl } = ctx(req);
  const key = need(issueKey, 'Issue');
  try {
    const issue = await getIssue(key);
    let card: ModelCardPayload | null = null;
    try {
      const found = matchCard(await searchModelCards(), `${issue.summary}\n${issue.description}`);
      card = found ? toPayload(found) : null;
    } catch {
      /* Confluence unavailable: the agent falls back to its own lookup / seeded defaults */
    }
    const st = await recorded(await backend.diagnose(key, { summary: issue.summary, description: issue.description, projectKey: projectKey ?? issue.projectKey, modelCard: card }), 'ModelAudit', siteUrl);
    await notifyStateChange(publish, st);
    return st;
  } catch (e) {
    return friendly(e);
  }
});

resolver.define('panel.decide', async (req): Promise<IssueState> => {
  const { issueKey, siteUrl } = ctx(req);
  const decision = (req.payload as { decision?: string }).decision;
  if (decision !== 'rollback' && decision !== 'patch_retrain' && decision !== 'monitor') throw new Error('Unknown remediation option');
  try {
    const st = await recorded(await backend.decide(need(issueKey, 'Issue'), decision as RemediationId), 'Jira user (issue panel)', siteUrl);
    await notifyStateChange(publish, st);
    return st;
  } catch (e) {
    return friendly(e);
  }
});

resolver.define('ledger.view', async (req) => ledgerView(need(ctx(req).issueKey, 'Issue')));
/** Read-only: tampers with an in-memory copy of the chain to show the verifier catches it. */
resolver.define('ledger.drill', async (req) => ledgerDrill(need(ctx(req).issueKey, 'Issue')));

resolver.define('twg.blastRadius', async (req) => {
  const { issueKey } = ctx(req);
  const owner = (req.payload as { owner?: string | null } | undefined)?.owner ?? null;
  return getOrganizationalBlastRadius(need(issueKey, 'Issue'), undefined, owner);
});

// -------------------------------------------------------------- Project control room
const SCENARIO_BY_NAME: Record<string, string> = { fraudshield: 'fraudshield', churnguard: 'churnguard', creditrank: 'creditrank' };

async function cachedScenarioReport(id: string): Promise<DiagnosticReport> {
  const key = `report:${id}`;
  const hit = await kvs.get<{ at: number; report: DiagnosticReport }>(key);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.report;
  const report = await backend.scenarioReport(id);
  await kvs.set(key, { at: Date.now(), report });
  return report;
}

resolver.define('project.overview', async (req): Promise<ProjectOverview> => {
  const { projectKey, siteUrl } = ctx(req);
  const key = need(projectKey, 'Project');
  const cards = await searchModelCards();
  const base = siteUrl.replace(/\/$/, '');
  const models: MonitoredModel[] = await Promise.all(
    cards.map(async (c) => {
      const scenarioId = SCENARIO_BY_NAME[c.modelName.toLowerCase()] ?? null;
      let report: DiagnosticReport | null = null;
      if (scenarioId) {
        try {
          report = await cachedScenarioReport(scenarioId);
        } catch {
          report = null;
        }
      }
      const issues = await findOpenIssuesForModel(key, c.modelName).catch(() => []);
      return {
        pageId: c.pageId, title: c.title, url: c.url, modelName: c.modelName, modelVersion: c.modelVersion, sla: c.sla, scenarioId,
        healthScore: report?.health.score ?? null, severity: report?.severity ?? null, lastCheck: report?.generated_at ?? null,
        slaBreaches: report?.sla_breaches ?? null,
        openIssues: issues.map((i) => ({ key: i.key, summary: i.summary, url: `${base}/browse/${i.key}` })),
      };
    }),
  );
  const scored = models.filter((m) => m.healthScore !== null);
  const att = withAttention(models);
  return {
    models: att.models,
    summary: summaryWithAttention({
      monitored: models.length,
      activeBreaches: models.reduce((n, m) => n + (m.slaBreaches ?? 0), 0),
      openDriftTickets: models.reduce((n, m) => n + m.openIssues.length, 0),
      meanHealth: scored.length ? Math.round(scored.reduce((n, m) => n + (m.healthScore ?? 0), 0) / scored.length) : null,
    }, att.unwatchedBreaches),
    seeded: !!(await getSeedRecord(key)) || models.length > 0,
  };
});

/**
 * A person opens an incident for a model that breaches its SLA while no open issue mentions it. The facts are checked
 * again here (never trusted from the browser), an existing open issue is reused, and nothing is analysed or approved.
 */
resolver.define('project.openIncident', async (req): Promise<OpenIncidentResult> => {
  const { projectKey, siteUrl } = ctx(req);
  const key = need(projectKey, 'Project');
  const pageId = String((req.payload as { pageId?: string }).pageId ?? '');
  const card = (await searchModelCards()).find((c) => c.pageId === pageId);
  if (!card) throw new Error('That Model Card was not found');
  const base = siteUrl.replace(/\/$/, '');
  const existing = await findOpenIssuesForModel(key, card.modelName);
  if (existing.length) return { key: existing[0].key, url: `${base}/browse/${existing[0].key}`, created: false };
  const scenarioId = SCENARIO_BY_NAME[card.modelName.toLowerCase()] ?? null;
  const report = scenarioId ? await cachedScenarioReport(scenarioId).catch(() => null) : null;
  if (!report || report.sla_breaches <= 0) throw new Error('This model is not breaching its SLA, so no incident was opened');
  const draft = incidentDraft({
    modelName: card.modelName, modelVersion: card.modelVersion, slaBreaches: report.sla_breaches,
    healthScore: report.health.score, lastCheck: report.generated_at,
  });
  const issue = await createIssue(key, await pickIssueTypeId(key), draft.summary,
    adfDoc(...draft.lines, [{ text: 'Model Card: ' }, { text: card.title, href: card.url }]), draft.labels);
  await addRemoteLink(issue.key, card.url, card.title).catch(() => undefined);
  return { key: issue.key, url: `${base}/browse/${issue.key}`, created: true };
});

resolver.define('project.seed', async (req): Promise<SeedResult> => {
  const { projectKey, siteUrl } = ctx(req);
  return seedDemoWorkspace(need(projectKey, 'Project'), siteUrl);
});

resolver.define('project.scenarioReport', async (req): Promise<DiagnosticReport> => {
  const id = String((req.payload as { id?: string }).id ?? '');
  if (!Object.values(SCENARIO_BY_NAME).includes(id)) throw new Error('Unknown scenario');
  try {
    return await cachedScenarioReport(id);
  } catch (e) {
    return friendly(e);
  }
});

/** Verify-the-fix: same reference and thresholds, production data from before and after a remediation. */
resolver.define('project.verifyFix', async (req): Promise<FixComparison> => {
  const body = parseVerifyFixRequest(req.payload as Record<string, unknown>);
  try {
    return await backend.verifyFix(body);
  } catch (e) {
    return friendly(e);
  }
});

/** Detector self-test: the agent plants known faults in synthetic data and reports what the engine really caught. */
resolver.define('project.selftest', async (): Promise<SelfTestResult> => {
  try {
    return await backend.selfTest();
  } catch (e) {
    return friendly(e);
  }
});

const MAX_CSV = 2 * 1024 * 1024; // keeps the invocation payload well inside Forge limits

resolver.define('project.csvReport', async (req): Promise<DiagnosticReport> => {
  const p = req.payload as Partial<CsvRequest>;
  if (typeof p.reference !== 'string' || typeof p.production !== 'string') throw new Error('Both CSV files are required');
  if (p.reference.length > MAX_CSV || p.production.length > MAX_CSV) throw new Error('CSV files must be under 2 MB each');
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  try {
    return await backend.csvReport({
      reference: p.reference, production: p.production,
      model_name: String(p.model_name ?? 'Uploaded model').slice(0, 80),
      model_version: String(p.model_version ?? 'custom').slice(0, 20),
      min_precision: num(p.min_precision, 0.9), max_psi: num(p.max_psi, 0.2), max_null_rate: num(p.max_null_rate, 0.02),
    });
  } catch (e) {
    return friendly(e);
  }
});

/** Site-wide fleet view for the dashboard gadget (a gadget has no project context). */
resolver.define('fleet.overview', async (req): Promise<ProjectOverview> => {
  const base = ctx(req).siteUrl.replace(/\/$/, '');
  const cards = await searchModelCards();
  const models: MonitoredModel[] = await Promise.all(
    cards.map(async (c) => {
      const scenarioId = SCENARIO_BY_NAME[c.modelName.toLowerCase()] ?? null;
      let report: DiagnosticReport | null = null;
      if (scenarioId) report = await cachedScenarioReport(scenarioId).catch(() => null);
      const issues = await findOpenIssuesForModel(null, c.modelName).catch(() => []);
      return {
        pageId: c.pageId, title: c.title, url: c.url, modelName: c.modelName, modelVersion: c.modelVersion, sla: c.sla, scenarioId,
        healthScore: report?.health.score ?? null, severity: report?.severity ?? null, lastCheck: report?.generated_at ?? null,
        slaBreaches: report?.sla_breaches ?? null,
        openIssues: issues.map((i) => ({ key: i.key, summary: i.summary, url: `${base}/browse/${i.key}` })),
      };
    }),
  );
  const scored = models.filter((m) => m.healthScore !== null);
  const att = withAttention(models);
  return {
    models: att.models, seeded: models.length > 0,
    summary: summaryWithAttention({
      monitored: models.length, activeBreaches: models.reduce((n, m) => n + (m.slaBreaches ?? 0), 0),
      openDriftTickets: models.reduce((n, m) => n + m.openIssues.length, 0),
      meanHealth: scored.length ? Math.round(scored.reduce((n, m) => n + (m.healthScore ?? 0), 0) / scored.length) : null,
    }, att.unwatchedBreaches),
  };
});

resolver.define('integrations.status', async (req) => {
  const { projectKey } = ctx(req);
  const [twg, agent] = await Promise.all([
    twgConnectivity(),
    backend.scenarios().then(() => ({ reachable: true as const }), () => ({ reachable: false as const })),
  ]);
  let ledgerEntries = 0;
  let ledgerIssues = 0;
  let ledgerAllValid = true;
  if (projectKey) {
    const keys = await listProjectIssueKeys(projectKey).catch(() => [] as string[]);
    for (const k of keys) {
      const v = await ledgerView(k).catch(() => null);
      if (v && v.verification.entryCount) { ledgerIssues++; ledgerEntries += v.verification.entryCount; ledgerAllValid = ledgerAllValid && v.verification.valid; }
    }
  }
  return { agent, twg, ledger: { entries: ledgerEntries, issues: ledgerIssues, allValid: ledgerAllValid } };
});

export const handler = resolver.getDefinitions();
