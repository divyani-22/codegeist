import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideTransition, handleValidator } from '../src/workflow/validatorCore.ts';

const prop = (o: object = {}) => ({ severity: 'critical', healthScore: 41, model: 'FraudShield v2.4', state: 'input-required', decision: '', topCause: 'Android 14 nulls', ...o });

test('unrelated issues (no modelaudit property) are never blocked', () => {
  assert.deepEqual(decideTransition(null), { result: true });
});

test('a degraded model blocks the transition until a human decision has been carried out', () => {
  const blocked = decideTransition(prop());
  assert.equal(blocked.result, false);
  assert.match(blocked.errorMessage!, /FraudShield v2\.4/);
  assert.match(blocked.errorMessage!, /critical/);
  assert.match(blocked.errorMessage!, /approve a remediation/i);
  assert.equal(decideTransition(prop({ state: 'failed' })).result, false);
  assert.equal(decideTransition(prop({ state: 'completed', decision: 'rollback' })).result, true);
});

test('a healthy model passes whatever the state', () => {
  assert.equal(decideTransition(prop({ severity: 'healthy', healthScore: 95, state: 'input-required' })).result, true);
});

test('handler reads the property for the issue and fails open, with a note, when it cannot', async () => {
  const seen: string[] = [];
  const ok = await handleValidator({ issue: { key: 'ML-14' } }, { getProperty: async (k) => { seen.push(k); return prop(); } });
  assert.equal(ok.result, false);
  assert.deepEqual(seen, ['ML-14']);

  const open = await handleValidator({ issue: { key: 'ML-14' } }, { getProperty: async () => { throw new Error('internal secret'); } });
  assert.equal(open.result, true);
  assert.ok(!JSON.stringify(open).includes('internal secret'));

  assert.equal((await handleValidator({}, { getProperty: async () => prop() })).result, true);
  assert.equal((await handleValidator({ issue: { key: '../x' } }, { getProperty: async () => prop() })).result, true);
  assert.equal((await handleValidator({ issue: { id: '10042' } }, { getProperty: async () => prop() })).result, false);
});

test('error message is short and has no markup', () => {
  const m = decideTransition(prop({ topCause: '<script>x</script>'.repeat(40) })).errorMessage!;
  assert.ok(m.length <= 400);
  assert.ok(!/[<>]/.test(m));
});

test('manifest wires the validator to its function', async () => {
  const { readFileSync } = await import('node:fs');
  const m = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  assert.match(m, /jira:workflowValidator:\s*\n\s*- key: modelaudit-decision-validator/);
  assert.match(m, /- key: decision-validator\s*\n\s*handler: workflowValidator\.validate/);
  assert.match(readFileSync(new URL('../src/workflowValidator.ts', import.meta.url), 'utf8'), /export const validate\b/);
});
