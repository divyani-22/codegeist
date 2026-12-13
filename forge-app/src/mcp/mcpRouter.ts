/** Routing + shaping for the three ModelAudit MCP tools. Dependencies are injected so this is unit-testable. */

export const ACTION_KEYS = ['get-model-diagnostics', 'get-model-card-sla', 'verify-audit-ledger'] as const;
export type ActionKey = (typeof ACTION_KEYS)[number];

export interface RouterDeps {
  diagnostics(input: { issueKey?: string; modelName?: string }): Promise<any>;
  sla(modelName: string): Promise<any>;
  ledger(issueKey: string): Promise<any>;
}

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
const clean = (v: unknown, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export class ToolInputError extends Error {}

export async function routeAction(action: string, payload: Record<string, unknown> | undefined, deps: RouterDeps) {
  const p = payload ?? {};
  switch (action) {
    case 'get-model-diagnostics': {
      const issueKey = clean(p.issueKey, 40).toUpperCase();
      const modelName = clean(p.modelName);
      if (!issueKey && !modelName) throw new ToolInputError('Provide issueKey or modelName.');
      if (issueKey && !ISSUE_KEY.test(issueKey)) throw new ToolInputError(`"${issueKey}" is not a valid Jira issue key.`);
      return deps.diagnostics({ issueKey: issueKey || undefined, modelName: modelName || undefined });
    }
    case 'get-model-card-sla': {
      const modelName = clean(p.modelName);
      if (!modelName) throw new ToolInputError('modelName is required.');
      return deps.sla(modelName);
    }
    case 'verify-audit-ledger': {
      const issueKey = clean(p.issueKey, 40).toUpperCase();
      if (!ISSUE_KEY.test(issueKey)) throw new ToolInputError('issueKey is required, e.g. MI-3.');
      return deps.ledger(issueKey);
    }
    default:
      throw new ToolInputError(`Unknown ModelAudit action "${action}".`);
  }
}

/** Compact, tool-friendly summary of a DiagnosticReport (shape matches src/types/diagnostics.ts). */
export function summariseReport(r: any) {
  return {
    model: `${r.model_name} ${r.model_version}`,
    healthScore: r.health?.score ?? null,
    severity: r.severity,
    topDriftedFeatures: [...(r.feature_drift ?? [])].sort((a: any, b: any) => b.psi - a.psi).slice(0, 3)
      .map((f: any) => ({ feature: f.feature, psi: Number(f.psi.toFixed(3)), status: f.status, nullRateProduction: f.null_rate_production })),
    topFailingCohort: r.slices?.[0]
      ? { description: r.slices[0].description, trafficPct: r.slices[0].traffic_pct, errorRate: r.slices[0].error_rate, errorConcentration: r.slices[0].error_concentration }
      : null,
    slaBreaches: (r.sla_checks ?? []).filter((c: any) => !c.passed).map((c: any) => ({ check: c.name, threshold: c.threshold, observed: c.observed, detail: c.detail })),
    rootCause: r.root_cause_short ?? r.root_cause,
    incidentKind: r.incident_kind ?? null,
    precisionDrop: r.confidence
      ? { verdict: r.confidence.verdict, ci95Points: r.confidence.drop_ci_pp ?? null, note: r.confidence.reason ?? null }
      : null,
  };
}
