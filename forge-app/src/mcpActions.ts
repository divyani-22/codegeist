/**
 * Entry points for the ModelAudit MCP tools. The three Forge `action` modules each point at one exported name
 * below; all of them run through the same router (src/mcp/mcpRouter.ts).
 */
import { backend } from './services/backendClient';
import { matchCard, searchModelCards } from './services/confluenceService';
import { verifyChain } from './services/auditLedgerService';
import { withAppFallback } from './services/principal';
import { routeAction, summariseReport, ToolInputError, type RouterDeps } from './mcp/mcpRouter';

const SCENARIO_BY_NAME: Record<string, string> = { fraudshield: 'fraudshield', churnguard: 'churnguard', creditrank: 'creditrank' };

const deps: RouterDeps = {
  async diagnostics({ issueKey, modelName }) {
    if (issueKey) {
      const st = await backend.issueState(issueKey);
      if (!st.report) return { issueKey, state: st.state, message: 'No diagnostics have been run for this issue yet. Assign it to @ModelAudit or open the ModelAudit panel.' };
      return { issueKey, state: st.state, ...summariseReport(st.report), priorIncidents: st.precedent?.headline ?? null };
    }
    const scenario = SCENARIO_BY_NAME[(modelName ?? '').toLowerCase().split(/\s+/)[0]];
    if (!scenario) return { modelName, message: 'No monitored data source is connected for this model name.' };
    return summariseReport(await backend.scenarioReport(scenario));
  },
  async sla(modelName) {
    const card = matchCard(await searchModelCards(), modelName);
    if (!card) return { modelName, found: false, message: 'No Confluence Model Card matches this model name.' };
    return {
      found: true, model: `${card.modelName} ${card.modelVersion}`, modelCardUrl: card.url,
      thresholds: { minPrecision: card.sla.min_precision, maxPsi: card.sla.max_psi, maxNullRate: card.sla.max_null_rate },
      owner: card.sla.owner, previousStableVersion: card.sla.previous_stable_version,
    };
  },
  ledger: (issueKey) => verifyChain(issueKey),
};

async function run(action: string, payload: Record<string, unknown> | undefined) {
  try {
    const { result, principal } = await withAppFallback(() => routeAction(action, payload, deps));
    return { ok: true, principal, ...result };
  } catch (e) {
    return { ok: false, error: e instanceof ToolInputError ? e.message : 'ModelAudit could not complete this request.' };
  }
}

export const getModelDiagnostics = (payload: Record<string, unknown>) => run('get-model-diagnostics', payload);
export const getModelCardSla = (payload: Record<string, unknown>) => run('get-model-card-sla', payload);
export const verifyAuditLedger = (payload: Record<string, unknown>) => run('verify-audit-ledger', payload);
