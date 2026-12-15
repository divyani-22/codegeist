import type { MonitoredModel, ProjectOverview } from '../types/diagnostics';

/**
 * A model "needs an incident" when its latest check breaches at least one Model Card limit and no open Jira issue
 * mentions it. This is a plain fact about two systems; nothing is opened or changed until a person presses the button.
 */
export function isUnwatched(m: Pick<MonitoredModel, 'slaBreaches' | 'openIssues'>): boolean {
  return (m.slaBreaches ?? 0) > 0 && m.openIssues.length === 0;
}

export function withAttention(models: MonitoredModel[]): { models: MonitoredModel[]; unwatchedBreaches: number } {
  const marked = models.map((m) => ({ ...m, unwatched: isUnwatched(m) }));
  return { models: marked, unwatchedBreaches: marked.filter((m) => m.unwatched).length };
}

export interface IncidentDraft { summary: string; lines: string[]; labels: string[] }

/** Wording for the Jira issue a person opens from the fleet view. States only what the last check measured. */
export function incidentDraft(m: Pick<MonitoredModel, 'modelName' | 'modelVersion' | 'slaBreaches' | 'healthScore' | 'lastCheck'>): IncidentDraft {
  const n = m.slaBreaches ?? 0;
  const when = m.lastCheck ? ` on ${m.lastCheck.slice(0, 10)}` : '';
  return {
    summary: `[ML-ALERT] ${m.modelName} ${m.modelVersion} breaches its Model Card SLA`,
    lines: [
      `ModelAudit's latest check${when} found ${n} SLA breach${n === 1 ? '' : 'es'} for ${m.modelName} ${m.modelVersion}` +
        `${m.healthScore != null ? ` (health ${m.healthScore}/100)` : ''}, and no open issue mentions this model.`,
      'This issue was opened by a person from the ModelAudit fleet view. Assign it to ModelAudit to find the failing cohort and choose a remediation.',
    ],
    labels: ['ml-alert', 'modelaudit-flagged'],
  };
}

export function summaryWithAttention(summary: ProjectOverview['summary'], unwatched: number): ProjectOverview['summary'] {
  return { ...summary, unwatchedBreaches: unwatched };
}
