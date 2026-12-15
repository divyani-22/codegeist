import { test } from 'node:test';
import assert from 'node:assert/strict';
import { incidentDraft, isUnwatched, withAttention } from '../src/services/attention.ts';
import type { MonitoredModel } from '../src/types/diagnostics.ts';

const issue = { key: 'MI-1', summary: 'x', url: 'u' };
const model = (over: Partial<MonitoredModel>): MonitoredModel => ({
  pageId: '1', title: 't', url: 'u', modelName: 'FraudShield', modelVersion: 'v2.4',
  sla: { precision_min: 0.9, psi_max: 0.2, null_rate_max: 0.02 } as never, scenarioId: 'fraudshield',
  healthScore: 60, severity: 'critical', lastCheck: '2026-12-15T10:00:00Z', slaBreaches: 3, openIssues: [], ...over,
});

test('breach with no open issue is unwatched', () => assert.equal(isUnwatched(model({})), true));
test('breach with an open issue is watched', () => assert.equal(isUnwatched(model({ openIssues: [issue] })), false));
test('healthy model is never unwatched', () => assert.equal(isUnwatched(model({ slaBreaches: 0 })), false));
test('unchecked model (null breaches) is not flagged', () => assert.equal(isUnwatched(model({ slaBreaches: null })), false));

test('withAttention marks and counts', () => {
  const r = withAttention([model({}), model({ pageId: '2', openIssues: [issue] }), model({ pageId: '3', slaBreaches: 0 })]);
  assert.equal(r.unwatchedBreaches, 1);
  assert.deepEqual(r.models.map((m) => m.unwatched), [true, false, false]);
});

test('draft states only measured facts and never claims a cause', () => {
  const d = incidentDraft(model({ slaBreaches: 1 }));
  assert.match(d.summary, /FraudShield v2\.4/);
  assert.match(d.lines[0], /1 SLA breach for/);
  assert.doesNotMatch(d.lines.join(' '), /caused|because|root cause/i);
  assert.ok(d.labels.includes('ml-alert') && d.labels.includes('modelaudit-flagged'));
});
