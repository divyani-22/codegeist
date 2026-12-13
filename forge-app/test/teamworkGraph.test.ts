import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TWG_MAX_PAGE, TWG_OPERATION_NAME, TWG_QUERIES, buildBlastRadius, errorDetail, isConnected, parseTeams, userAri } from '../src/services/teamworkGraphParser.ts';

const people = { assignee: { accountId: 'a1', displayName: 'Asha' }, reporter: { accountId: 'a1', displayName: 'Asha' }, modelCardOwner: 'Fraud ML Team' };

test('parses teams from nodes and from edges, ignoring nameless entries', () => {
  const a = parseTeams({ data: { atlassianUserInTeams: { nodes: [{ displayName: 'Fraud ML', members: { totalCount: 7 } }, { id: 'x' }] } } });
  assert.deepEqual(a, [{ name: 'Fraud ML', memberCount: 7 }]);
  const b = parseTeams({ data: { atlassianUserInTeams: { edges: [{ node: { team: { name: 'Platform' } } }] } } });
  assert.deepEqual(b, [{ name: 'Platform', memberCount: null }]);
});

test('GraphQL errors or empty data parse to no teams and not connected', () => {
  assert.deepEqual(parseTeams({ errors: [{ message: 'boom' }], data: null }), []);
  assert.deepEqual(parseTeams(null), []);
  assert.equal(isConnected({ errors: [{ message: 'x' }] }), false);
  assert.equal(isConnected({ data: { __typename: 'Query' } }), true);
  assert.equal(errorDetail({ errors: [{ message: 'Not authorised' }] }), 'Not authorised');
  assert.equal(errorDetail(null, 403), 'HTTP 403');
});

test('live source only when the graph returned teams', () => {
  const live = buildBlastRadius({ reachable: true, detail: 'ok', teams: [{ name: 'Fraud ML', memberCount: 7 }] }, people);
  assert.equal(live.source, 'teamwork-graph-live');
  assert.deepEqual(live.owningTeams, [{ name: 'Fraud ML', memberCount: 7 }]);
  assert.equal(live.recommendedReviewers.length, 1); // assignee and reporter are the same person
});

test('reachable-but-empty and unreachable graphs both fall back to Jira data, never labelled live', () => {
  for (const reachable of [true, false]) {
    const r = buildBlastRadius({ reachable, detail: 'none', teams: [] }, people);
    assert.equal(r.source, 'jira-fallback');
    assert.deepEqual(r.owningTeams, [{ name: 'Fraud ML Team', memberCount: null }]);
    assert.equal(r.twgConnectivity.reachable, reachable);
  }
  assert.deepEqual(buildBlastRadius({ reachable: false, detail: '', teams: [] }, {}).owningTeams, []);
});

test('every Teamwork Graph query has a valid operation name, repeats it in its text, and stays curated', () => {
  const all = Object.values(TWG_QUERIES);
  assert.ok(all.length >= 2);
  for (const q of all) {
    assert.match(q.name, TWG_OPERATION_NAME, `${q.name} must look like <prefix3+>_<op4+>`);
    assert.ok(q.text.startsWith(`query ${q.name}`), `${q.name}: text must declare the same operation name`);
    assert.doesNotMatch(q.text, /cypherQuery|confluencePageOwners|confluencePageContributors/);
    for (const m of q.text.matchAll(/first:\s*(\d+)/g)) assert.ok(Number(m[1]) <= 25);
  }
  assert.equal(TWG_MAX_PAGE, 25);
  // the pattern itself rejects names without a prefix/op split
  for (const bad of ['userTeams', 'ab_userTeams', 'modelAudit_abc', 'modelAudit-userTeams']) assert.doesNotMatch(bad, TWG_OPERATION_NAME);
});

test('HTTP 200 carrying GraphQL errors (DataFetchingException) is treated as not connected with no teams', () => {
  const res = { data: null, errors: [{ message: 'DataFetchingException: upstream failed' }] };
  assert.equal(isConnected(res), false);
  assert.deepEqual(parseTeams(res), []);
  assert.equal(errorDetail(res, 200), 'DataFetchingException: upstream failed');
  // partial data next to errors must not be trusted as live either
  const partial = { data: { atlassianUserInTeams: { nodes: [{ displayName: 'Ghost' }] } }, errors: [{ message: 'partial failure' }] };
  assert.deepEqual(parseTeams(partial), []);
  assert.equal(buildBlastRadius({ reachable: isConnected(partial), detail: 'x', teams: parseTeams(partial) }, people).source, 'jira-fallback');
});

test('teams query matches the documented curated shape (edges/node, AtlassianTeam, no guessed fields)', () => {
  const q = TWG_QUERIES.userTeams.text;
  assert.match(q, /atlassianUserInTeams\(userId: \$userId, first: 25\)/);
  assert.match(q, /edges \{ node \{ \.\.\. on AtlassianTeam \{ id displayName \} \} \}/);
  assert.doesNotMatch(q, /nodes|members|totalCount/);
  const res = { data: { atlassianUserInTeams: { edges: [{ node: { id: 'ari:cloud:identity::team/t1', displayName: 'Fraud ML' } }, { node: {} }], pageInfo: { hasNextPage: false } } } };
  assert.deepEqual(parseTeams(res), [{ name: 'Fraud ML', memberCount: null }]);
});

test('user ids are sent as identity ARIs', () => {
  assert.equal(userAri('712020:abc'), 'ari:cloud:identity::user/712020:abc');
  assert.equal(userAri('ari:cloud:identity::user/712020:abc'), 'ari:cloud:identity::user/712020:abc');
});

test('nodes that failed with a 403 next to good ones are not shown as live', () => {
  const res = { data: { atlassianUserInTeams: { edges: [{ node: { displayName: 'Fraud ML' } }, { node: null }] } },
    errors: [{ message: 'teamsV2 status code is: 403' }] };
  assert.deepEqual(parseTeams(res), []);
  assert.equal(errorDetail(res, 200), 'teamsV2 status code is: 403');
});
