import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACTION_KEYS, routeAction, summariseReport, ToolInputError } from '../src/mcp/mcpRouter.ts';

const calls: string[] = [];
const deps = {
  diagnostics: async (i: unknown) => { calls.push(`diag:${JSON.stringify(i)}`); return { ok: 1 }; },
  sla: async (m: string) => { calls.push(`sla:${m}`); return { ok: 2 }; },
  ledger: async (k: string) => { calls.push(`ledger:${k}`); return { ok: 3 }; },
};

test('each action key routes to its dependency with cleaned input', async () => {
  calls.length = 0;
  await routeAction('get-model-diagnostics', { issueKey: ' mi-3 ' }, deps);
  await routeAction('get-model-diagnostics', { modelName: 'FraudShield' }, deps);
  await routeAction('get-model-card-sla', { modelName: 'FraudShield' }, deps);
  await routeAction('verify-audit-ledger', { issueKey: 'mi-3' }, deps);
  assert.deepEqual(calls, ['diag:{"issueKey":"MI-3"}', 'diag:{"modelName":"FraudShield"}', 'sla:FraudShield', 'ledger:MI-3']);
  assert.equal(ACTION_KEYS.length, 3);
});

test('bad input is rejected before any dependency runs', async () => {
  calls.length = 0;
  await assert.rejects(routeAction('get-model-diagnostics', {}, deps), ToolInputError);
  await assert.rejects(routeAction('get-model-diagnostics', { issueKey: 'not a key' }, deps), ToolInputError);
  await assert.rejects(routeAction('get-model-card-sla', {}, deps), ToolInputError);
  await assert.rejects(routeAction('verify-audit-ledger', { issueKey: '../x' }, deps), ToolInputError);
  await assert.rejects(routeAction('nope', {}, deps), ToolInputError);
  assert.deepEqual(calls, []);
});

test('summariseReport keeps the top drifted features, worst cohort and failed SLA checks only', () => {
  const s = summariseReport({
    model_name: 'FraudShield', model_version: 'v2.4', severity: 'critical', health: { score: 60 }, root_cause_short: 'Android 14 nulls',
    feature_drift: [1, 2, 3, 4].map((n) => ({ feature: `f${n}`, psi: n / 10, status: 'warning', null_rate_production: 0 })),
    slices: [{ description: 'os=Android 14', traffic_pct: 0.1, error_rate: 0.4, error_concentration: 0.6 }],
    sla_checks: [{ name: 'PSI', threshold: 0.2, observed: 0.4, passed: false, detail: 'd' }, { name: 'P', threshold: 0.9, observed: 0.95, passed: true, detail: '' }],
  });
  assert.deepEqual(s.topDriftedFeatures.map((f: { feature: string }) => f.feature), ['f4', 'f3', 'f2']);
  assert.equal(s.slaBreaches.length, 1);
  assert.equal(s.healthScore, 60);
  assert.equal(s.topFailingCohort?.description, 'os=Android 14');
});

test('summariseReport passes on the precision-drop interval and the incident kind so agents do not overstate a drop', () => {
  const s = summariseReport({
    model_name: 'M', model_version: '1', severity: 'warning', health: { score: 80 }, feature_drift: [], slices: [], sla_checks: [],
    incident_kind: 'performance_regression_only',
    confidence: { verdict: 'not_confirmed', drop_ci_pp: [-2.5, 0.8], reason: 'The 95% interval of the precision drop includes zero, so the drop may be sampling noise.' },
  }) as { incidentKind: string; precisionDrop: { verdict: string; ci95Points: number[] | null; note: string | null } };
  assert.equal(s.incidentKind, 'performance_regression_only');
  assert.equal(s.precisionDrop.verdict, 'not_confirmed');
  assert.deepEqual(s.precisionDrop.ci95Points, [-2.5, 0.8]);
  assert.match(s.precisionDrop.note ?? '', /sampling noise/);
});

test('summariseReport still works on reports without the new fields', () => {
  const s = summariseReport({ model_name: 'M', model_version: '1', severity: 'healthy', health: { score: 99 } }) as { incidentKind: string | null; precisionDrop: unknown };
  assert.equal(s.incidentKind, null);
  assert.equal(s.precisionDrop, null);
});
