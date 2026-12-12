/**
 * Live refresh, publishing side. After the issue panel diagnoses or records a decision, tell every other open copy of
 * the panel on the same issue (another tab, another person) to reload. Only the state name is sent: the event carries
 * no report data, so nothing sensitive travels through the channel; receivers re-fetch through their own permissions.
 *
 * Forge limits: `publish` works only for functions invoked from the app frontend (our resolvers) and reaches
 * subscribers of the same module on the same issue. Rovo actions and triggers cannot use it.
 */
import type { IssueState } from '../types/diagnostics';

export const CHANNEL = 'modelaudit-issue-state';

type Publish = (channel: string, payload: Record<string, unknown>) => Promise<unknown>;

/** Best effort: a realtime outage must never fail a diagnosis or an approval. */
export async function notifyStateChange(publish: Publish, st: Pick<IssueState, 'state'>): Promise<void> {
  try {
    await publish(CHANNEL, { type: 'state', state: st.state });
  } catch {
    /* ignore */
  }
}
