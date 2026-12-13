/**
 * Jira Automation custom action: "Check ModelAudit ship gate". Use it inside a rule (for example on a status
 * transition) so the rule stops, and the owner is told why, when a model is not safe to ship.
 *
 * Contract (Forge docs, action module): the function receives the configured inputs as `payload`. Returning
 * `{ errors: [{ message }] }` fails the action, stops the rule and shows the message in the Audit Log; returning
 * normally lets the rule continue. A thrown exception only produces a generic message, so we return errors instead.
 */
import type { GateInput, GateDecision } from '../gate/shipGate';

export interface AutomationGateDeps {
  state(issueKey: string): Promise<{ report: GateInput['report'] }>;
  ledger(issueKey: string): Promise<GateInput['ledger']>;
  decide(input: GateInput): GateDecision;
}

export interface ActionErrors { errors: { message: string }[] }

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
const fail = (message: string): ActionErrors => ({ errors: [{ message: message.slice(0, 500) }] });

export async function handleAutomationGate(
  payload: { issueKey?: unknown } | undefined,
  deps: AutomationGateDeps,
): Promise<Record<string, never> | ActionErrors> {
  const raw = typeof payload?.issueKey === 'string' ? payload.issueKey.trim().toUpperCase() : '';
  if (!ISSUE_KEY.test(raw)) return fail('ModelAudit: set "Issue key" to a Jira issue key such as MI-3 (for example the smart value {{issue.key}}).');
  try {
    const [st, ledger] = await Promise.all([deps.state(raw), deps.ledger(raw)]);
    const d = deps.decide({ report: st.report, ledger });
    if (d.decision === 'ship') return {};
    return fail(`ModelAudit blocked ${raw}: ${d.reason}`);
  } catch {
    return fail(`ModelAudit could not complete the check for ${raw}; failing closed. Re-run the rule.`);
  }
}
