import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBlastRadius, errorDetail, isConnected, parseTeams } from '../src/services/teamworkGraphParser.ts';

const people = { assignee: { accountId: 'a1', displayName: 'Asha' }, reporter: { accountId: 'a1', displayName: 'Asha' }, modelCardOwner: 'Fraud ML Team' };

test('parses teams from nodes and from edges, ignoring nameless entries', () => {
  const a = parseTeams({ data: { user: { teams: { nodes: [{ displayName: 'Fraud ML', members: { totalCount: 7 } }, { id: 'x' }] } } } });
  assert.deepEqual(a, [{ name: 'Fraud ML', memberCount: 7 }]);
  const b = parseTeams({ data: { user: { teams: { edges: [{ node: { name: 'Platform' } }] } } } });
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
