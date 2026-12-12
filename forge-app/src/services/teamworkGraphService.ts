import api, { route } from '@forge/api';
import {
  TWG_QUERIES, buildBlastRadius, errorDetail, isConnected, parseTeams, userAri,
  type BlastRadius, type OwningTeam, type TwgResponse,
} from './teamworkGraphParser';

export type { BlastRadius };

const TIMEOUT_MS = 4000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

async function twg(q: { name: string; text: string }, variables?: Record<string, unknown>): Promise<{ res: TwgResponse | null; status: number }> {
  const r = await withTimeout(api.asUser().requestTeamworkGraph(q.text, variables, q.name), TIMEOUT_MS);
  let body: TwgResponse | null = null;
  try { body = (await r.json()) as TwgResponse; } catch { /* non-JSON body */ }
  // Keep the body even when HTTP is 200: callers must look at `errors` and `data`, not just r.ok.
  return { res: body, status: r.status };
}

/** Live connectivity probe used by the Control Room status bar. Never throws. */
export async function twgConnectivity(): Promise<{ reachable: boolean; detail: string }> {
  try {
    const { res, status } = await twg(TWG_QUERIES.echo);
    return isConnected(res) ? { reachable: true, detail: 'Teamwork Graph responded' } : { reachable: false, detail: errorDetail(res, status) };
  } catch (e) {
    return { reachable: false, detail: e instanceof Error ? e.message.slice(0, 140) : 'unreachable' };
  }
}

async function jiraPeople(issueKey: string) {
  const r = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=assignee,reporter`);
  if (!r.ok) return {};
  const d = (await r.json()) as { fields?: { assignee?: any; reporter?: any } };
  return { assignee: d.fields?.assignee ?? null, reporter: d.fields?.reporter ?? null };
}

/**
 * Who owns and should review a model incident. Uses the Teamwork Graph when it answers with teams; otherwise
 * returns a Jira-derived view explicitly labelled `jira-fallback` (the data is never presented as live).
 */
export async function getOrganizationalBlastRadius(
  issueKey: string,
  assigneeAccountId?: string | null,
  modelCardOwner?: string | null,
): Promise<BlastRadius> {
  const people = { ...(await jiraPeople(issueKey).catch(() => ({}))), modelCardOwner };
  const p = people as { assignee?: { accountId?: string } | null; reporter?: { accountId?: string } | null };
  // When the incident is assigned to the ModelAudit agent, the assignee has no teams, so the reporter is tried too.
  const candidates = [...new Set([assigneeAccountId ?? p.assignee?.accountId, p.reporter?.accountId]
    .filter((x): x is string => typeof x === 'string' && x.length > 0))];
  let live: { reachable: boolean; detail: string; teams: OwningTeam[] } = { reachable: false, detail: 'not attempted', teams: [] };
  try {
    const probe = await twgConnectivity();
    live = { ...probe, teams: [] };
    // Tried even when the echo probe failed: a failed echo must not hide a working curated query.
    for (const accountId of candidates) {
      const { res, status } = await twg(TWG_QUERIES.userTeams, { userId: userAri(accountId) });
      const teams = parseTeams(res);
      if (teams.length) { live = { reachable: true, detail: 'Teamwork Graph responded', teams }; break; }
      live.detail = isConnected(res)
        ? 'Teamwork Graph reachable; the assignee and reporter are in no Atlassian team yet'
        : `Teams query failed: ${errorDetail(res, status)}`;
    }
  } catch (e) {
    live = { reachable: false, detail: e instanceof Error ? e.message.slice(0, 140) : 'unreachable', teams: [] };
  }
  return buildBlastRadius(live, people);
}
