/** Pure parsing/merging for Teamwork Graph responses (kept free of Forge imports so it can be unit-tested). */

export interface OwningTeam {
  name: string;
  /** null when the source does not report a member count (never guessed). */
  memberCount: number | null;
}

export interface Reviewer {
  accountId?: string;
  displayName: string;
  reason: string;
}

export interface BlastRadius {
  source: 'teamwork-graph-live' | 'jira-fallback';
  owningTeams: OwningTeam[];
  recommendedReviewers: Reviewer[];
  twgConnectivity: { reachable: boolean; detail: string };
}

export interface TwgResponse {
  data?: Record<string, any> | null;
  errors?: { message?: string }[] | null;
}

export const CONNECTIVITY_QUERY = 'query ModelAuditTwgEcho { __typename }';

/**
 * Best-effort query: the teams a person belongs to. The Teamwork Graph schema is still evolving, so the parser
 * below accepts either `nodes` or `edges{node}` lists and treats any GraphQL error as "not live".
 */
export const TEAMS_QUERY = `query ModelAuditTeams($accountId: ID!) {
  user(accountId: $accountId) {
    accountId
    name
    teams { nodes { id displayName members { totalCount } } }
  }
}`;

const asList = (v: any): any[] => (Array.isArray(v?.nodes) ? v.nodes : Array.isArray(v?.edges) ? v.edges.map((e: any) => e?.node).filter(Boolean) : []);

export function parseTeams(res: TwgResponse | null | undefined): OwningTeam[] {
  if (!res || (res.errors && res.errors.length) || !res.data) return [];
  const teams = asList(res.data.user?.teams);
  const out: OwningTeam[] = [];
  for (const t of teams) {
    const name = typeof t?.displayName === 'string' ? t.displayName : typeof t?.name === 'string' ? t.name : '';
    if (!name) continue;
    const count = t?.members?.totalCount ?? t?.memberCount;
    out.push({ name, memberCount: typeof count === 'number' && Number.isFinite(count) ? count : null });
  }
  return out;
}

export const isConnected = (res: TwgResponse | null | undefined) => !!res && !(res.errors && res.errors.length) && !!res.data;

export function errorDetail(res: TwgResponse | null | undefined, status?: number): string {
  if (res?.errors?.length) return String(res.errors[0].message ?? 'GraphQL error').slice(0, 140);
  return status ? `HTTP ${status}` : 'no response';
}

export interface JiraPeople {
  assignee?: { accountId?: string; displayName?: string } | null;
  reporter?: { accountId?: string; displayName?: string } | null;
  modelCardOwner?: string | null;
}

/** Live data wins only when the Teamwork Graph actually returned teams; otherwise the Jira-derived view is labelled as such. */
export function buildBlastRadius(
  live: { reachable: boolean; detail: string; teams: OwningTeam[] },
  people: JiraPeople,
): BlastRadius {
  const reviewers: Reviewer[] = [];
  const add = (p: { accountId?: string; displayName?: string } | null | undefined, reason: string) => {
    if (!p?.displayName || reviewers.some((r) => r.accountId && r.accountId === p.accountId)) return;
    reviewers.push({ accountId: p.accountId, displayName: p.displayName, reason });
  };
  add(people.assignee, 'Assignee of this incident');
  add(people.reporter, 'Reported this incident');
  const twgConnectivity = { reachable: live.reachable, detail: live.detail };
  if (live.reachable && live.teams.length) {
    return { source: 'teamwork-graph-live', owningTeams: live.teams, recommendedReviewers: reviewers, twgConnectivity };
  }
  const owningTeams: OwningTeam[] = people.modelCardOwner ? [{ name: people.modelCardOwner, memberCount: null }] : [];
  return { source: 'jira-fallback', owningTeams, recommendedReviewers: reviewers, twgConnectivity };
}
