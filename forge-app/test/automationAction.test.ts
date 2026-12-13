import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleAutomationGate } from '../src/automation/gateActionCore.ts';
import { shipDecision } from '../src/gate/shipGate.ts';

const healthy = { severity: 'healthy', health: { score: 95 }, root_cause_short: 'None', sla_checks: [] };
const broken = { severity: 'critical', health: { score: 40 }, root_cause_short: 'Android nulls', sla_checks: [] };
const deps = { state: async () => ({ report: healthy as any }), ledger: async () => ({ valid: true }), decide: shipDecision };

test('healthy model: the action succeeds with no errors so the rule continues', async () => {
  const r = await handleAutomationGate({ issueKey: 'MI-3' }, deps);
  assert.deepEqual(r, {});
});

test('blocked model: returns an errors list that stops the rule and names the reason', async () => {
  const r: any = await handleAutomationGate({ issueKey: 'mi-3' }, { ...deps, state: async () => ({ report: broken as any }) });
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0].message, /MI-3/);
  assert.match(r.errors[0].message, /Android nulls/);
});

test('bad or missing issue key is a usage error, never a pass', async () => {
  for (const p of [{}, { issueKey: '' }, { issueKey: '../x' }, undefined as any]) {
    const r: any = await handleAutomationGate(p, deps);
    assert.ok(r.errors?.length === 1, JSON.stringify(p));
  }
});

test('fails closed on dependency errors without leaking internals', async () => {
  const r: any = await handleAutomationGate({ issueKey: 'MI-3' }, { ...deps, ledger: async () => { throw new Error('secret-detail'); } });
  assert.equal(r.errors.length, 1);
  assert.ok(!JSON.stringify(r).includes('secret-detail'));
});
