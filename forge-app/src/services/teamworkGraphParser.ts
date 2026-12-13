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

/**
 * Teamwork Graph operations used by ModelAudit. Rules for this list:
 *  - only curated queries (never raw cypherQuery, which is blocked for new apps, and never the Confluence page
 *    owner/contributor queries, which return null nodes in Preview);
 *  - every operation carries a name of the form `<prefix>_<op>` (prefix of 3+ and op of 4+ alphanumerics);
 *  - list arguments never ask for more than 25 items.
 * The argument and field shapes of the curated queries are not verifiable offline: a mismatch surfaces as a
 * GraphQL error, which the service reports as "not live" and never shows as data.
 */
export const TWG_MAX_PAGE = 25;
export const TWG_OPERATION_NAME = /^[A-Za-z][A-Za-z0-9]{2,}_[A-Za-z0-9]{4,}$/;

export const TWG_QUERIES = {
  echo: {
    name: 'modelAudit_echo',
    text: 'query modelAudit_echo { echo }',
  },
  // Shape from Atlassian's curated-query docs: results come back as `edges { node }`, team fields sit behind
  // `... on AtlassianTeam`, and `userId` is an identity ARI (see userAri). Only `id` and `displayName` are
  // requested: asking for a field the type does not have fails the whole query.
  userTeams: {
    name: 'modelAudit_userTeams',
    text: `query modelAudit_userTeams($userId: ID!) {
  atlassianUserInTeams(userId: $userId, first: ${TWG_MAX_PAGE}) {
    edges { node { ... on AtlassianTeam { id displayName } } }
    pageInfo { hasNextPage }
  }
}`,
  },
} as const;

/** Curated queries take user ids as identity ARIs, not bare Jira account ids. */
export function userAri(accountId: string): string {
  const id = String(accountId).trim();
  return id.startsWith('ari:cloud:identity::user/') ? id : `ari:cloud:identity::user/${id}`;
}

const asList = (v: any): any[] => (Array.isArray(v?.nodes) ? v.nodes : Array.isArray(v?.edges) ? v.edges.map((e: any) => e?.node).filter(Boolean) : []);

export function parseTeams(res: TwgResponse | null | undefined): OwningTeam[] {
  // Partial data next to errors (for example nodes that failed with a 403) is never trusted as live.
  if (!res || (res.errors && res.errors.length) || !res.data) return [];
  const teams = asList(res.data.atlassianUserInTeams).map((n: any) => n?.team ?? n);
  const out: OwningTeam[] = [];
  for (const t of teams) {
    const name = typeof t?.displayName === 'string' ? t.displayName : typeof t?.name === 'string' ? t.name : '';
    if (!name) continue;
    const count = t?.members?.totalCount ?? t?.memberCount;
    out.push({ name, memberCount: typeof count === 'number' && Number.isFinite(count) ? count : null });
  }
  return out;
}

/** HTTP 200 is not success: a TWG error (for example a DataFetchingException) arrives inside `errors`. */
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
