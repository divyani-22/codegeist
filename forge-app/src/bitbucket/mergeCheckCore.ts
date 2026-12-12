/**
 * Bitbucket custom merge check: a pull request that references a ModelAudit incident (a Jira issue key in its title,
 * description or source branch) cannot merge while that incident is degraded and no remediation has been approved and
 * run. Same rule as the workflow validator. Pure logic; dependencies are injected.
 *
 * Contract (Forge docs, bitbucket:mergeCheck): the function receives { workspace, repository, pullrequest, trigger }
 * and must return { success: boolean, message?: string }. A thrown exception is treated as a failed check.
 */
import type { ModelAuditProperty, ValidatorResult } from '../workflow/validatorCore';

export interface PRCheckEvent {
  workspace: { uuid: string };
  repository: { uuid: string };
  pullrequest: { id: number };
  trigger: { type: string };
}
export interface MergeCheckResponse { success: boolean; message?: string }
export interface PullRequestText { title: string; description: string; branch: string }

export interface MergeCheckDeps {
  pullRequest(event: PRCheckEvent): Promise<PullRequestText>;
  getProperty(issueKey: string): Promise<ModelAuditProperty | null>;
  /** The shared degraded-and-undecided rule (workflow/validatorCore.decideTransition). */
  decide(p: ModelAuditProperty | null): ValidatorResult;
}

const KEY = /\b[A-Z][A-Z0-9_]+-\d+\b/g; // same shape as the Jira issue keys used elsewhere in the app
const MAX_KEYS = 10;

/** Issue keys must be written in capitals, as Jira prints them; lower-case look-alikes (v2-4, ml-15) are ignored. */
export function extractIssueKeys(text: string): string[] {
  return [...new Set(text.match(KEY) ?? [])].slice(0, MAX_KEYS);
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const RERUN = 'ModelAudit could not verify the linked incident. Re-run this check; the merge stays blocked until it can.';

export async function handleMergeCheck(event: PRCheckEvent, deps: MergeCheckDeps): Promise<MergeCheckResponse> {
  if (!event?.pullrequest || typeof event.pullrequest.id !== 'number') {
    return { success: false, message: 'ModelAudit received an unreadable pull request event. Re-run this check.' };
  }
  try {
    const pr = await deps.pullRequest(event);
    const keys = extractIssueKeys(`${pr.title}\n${pr.description}\n${pr.branch}`);
    const blockers: string[] = [];
    let linked = 0;
    for (const key of keys) {
      const prop = await deps.getProperty(key);
      if (!prop) continue;
      linked += 1;
      const d = deps.decide(prop);
      if (!d.result) blockers.push(`${key}: ${prop.model} is ${prop.severity} (health ${prop.healthScore}/100); approve a remediation in ModelAudit first.`);
    }
    if (blockers.length) return { success: false, message: clip(blockers.join(' '), 500) };
    return { success: true, message: linked ? `ModelAudit: ${linked} linked incident(s) healthy or already decided.` : 'No ModelAudit incident is referenced in this pull request.' };
  } catch {
    return { success: false, message: RERUN };
  }
}
