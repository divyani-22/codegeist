/**
 * Workflow validator: a Jira transition (for example "Done" or "Release") is refused while the issue's ML incident is
 * degraded and nobody has approved and run a remediation. Reads only the `modelaudit` issue property that the agent
 * writes; issues without it are never touched. Pure logic with injected dependencies.
 */
export interface ModelAuditProperty {
  severity: string; healthScore: number; model: string; state: string; decision: string; topCause: string;
}
export interface ValidatorResult { result: boolean; errorMessage?: string }

const plain = (s: string, max: number) => s.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

export function decideTransition(p: ModelAuditProperty | null): ValidatorResult {
  if (!p) return { result: true };
  if (p.severity === 'healthy' || p.state === 'completed') return { result: true };
  const why = plain(p.topCause ?? '', 140);
  return {
    result: false,
    errorMessage: plain(
      `ModelAudit: ${p.model} is ${p.severity} (health ${p.healthScore}/100)${why ? `: ${why}` : ''}. ` +
        'Open the ModelAudit panel and approve a remediation first, then move this issue.', 400),
  };
}

export interface ValidatorDeps { getProperty(issueRef: string): Promise<ModelAuditProperty | null> }

const REF = /^(?:[A-Z][A-Z0-9_]+-\d+|\d{1,12})$/;

/**
 * Fails open: if the property cannot be read, the transition is allowed. A validator that errored would otherwise
 * freeze unrelated Jira work; the fail-closed check for releases is the CI gate, not this.
 */
export async function handleValidator(payload: { issue?: { key?: string; id?: string } }, deps: ValidatorDeps): Promise<ValidatorResult> {
  const ref = String(payload?.issue?.key ?? payload?.issue?.id ?? '');
  if (!REF.test(ref)) return { result: true };
  try {
    return decideTransition(await deps.getProperty(ref));
  } catch {
    return { result: true };
  }
}
