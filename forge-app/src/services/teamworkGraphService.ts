import api, { route } from '@forge/api';
import {
  CONNECTIVITY_QUERY, TEAMS_QUERY, buildBlastRadius, errorDetail, isConnected, parseTeams,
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

async function twg(query: string, variables?: Record<string, unknown>): Promise<{ res: TwgResponse | null; status: number }> {
  const r = await withTimeout(api.asUser().requestTeamworkGraph(query, variables), TIMEOUT_MS);
  let body: TwgResponse | null = null;
  try { body = (await r.json()) as TwgResponse; } catch { /* non-JSON body */ }
  return { res: r.ok ? body : null, status: r.status };
}

/** Live connectivity probe used by the Control Room status bar. Never throws. */
export async function twgConnectivity(): Promise<{ reachable: boolean; detail: string }> {
  try {
    const { res, status } = await twg(CONNECTIVITY_QUERY);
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
  const accountId = assigneeAccountId ?? (people as { assignee?: { accountId?: string } }).assignee?.accountId;
  let live: { reachable: boolean; detail: string; teams: OwningTeam[] } = { reachable: false, detail: 'not attempted', teams: [] };
  try {
    const probe = await twgConnectivity();
    live = { ...probe, teams: [] };
    if (probe.reachable && accountId) {
      const { res, status } = await twg(TEAMS_QUERY, { accountId });
      live.teams = parseTeams(res);
      if (!live.teams.length) live.detail = res ? 'Teamwork Graph reachable; no teams returned for this user' : errorDetail(res, status);
    }
  } catch (e) {
    live = { reachable: false, detail: e instanceof Error ? e.message.slice(0, 140) : 'unreachable', teams: [] };
  }
  return buildBlastRadius(live, people);
}
