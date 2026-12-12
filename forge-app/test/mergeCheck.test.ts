import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractIssueKeys, handleMergeCheck } from '../src/bitbucket/mergeCheckCore.ts';
import { decideTransition } from '../src/workflow/validatorCore.ts';

const event = { workspace: { uuid: '{w}' }, repository: { uuid: '{r}' }, pullrequest: { id: 7 }, trigger: { type: 'on-merge' } };
const bad = { severity: 'critical', healthScore: 41, model: 'FraudShield v2.4', state: 'input-required', decision: '', topCause: 'Android 14 nulls' };
const good = { ...bad, severity: 'healthy', healthScore: 96 };
const done = { ...bad, state: 'completed', decision: 'rollback' };
const pr = (title: string, description = '', branch = '') => async () => ({ title, description, branch });
const props = (m: Record<string, object | null>) => async (k: string) => (m[k] ?? null) as never;
const base = { decide: decideTransition };

test('extracts unique upper-case issue keys from title, description and branch, capped', () => {
  assert.deepEqual(extractIssueKeys('Fix ML-14 and ml-15 and ML-14, see ABC_D-2'), ['ML-14', 'ABC_D-2']);
  assert.deepEqual(extractIssueKeys('feature/ML-3-retrain'), ['ML-3']);
  assert.deepEqual(extractIssueKeys('nothing here, v2-4 or X-1y'), []);
  assert.equal(extractIssueKeys(Array.from({ length: 30 }, (_, i) => `ML-${i + 1}`).join(' ')).length, 10);
});

test('a PR that references no ModelAudit incident passes, saying why', async () => {
  const r = await handleMergeCheck(event, { ...base, pullRequest: pr('Update README'), getProperty: props({}) });
  assert.equal(r.success, true);
  assert.match(r.message!, /no modelaudit incident/i);
  const unrelated = await handleMergeCheck(event, { ...base, pullRequest: pr('Fix PLAT-9'), getProperty: props({}) });
  assert.equal(unrelated.success, true);
});

test('blocks while a referenced incident is degraded and undecided, and names it', async () => {
  const r = await handleMergeCheck(event, { ...base, pullRequest: pr('Retrain model for ML-14'), getProperty: props({ 'ML-14': bad }) });
  assert.equal(r.success, false);
  assert.match(r.message!, /ML-14/);
  assert.match(r.message!, /FraudShield v2\.4/);
  assert.ok(r.message!.length <= 500);
});

test('passes when the incident is healthy or its remediation was approved and run', async () => {
  for (const p of [good, done]) {
    const r = await handleMergeCheck(event, { ...base, pullRequest: pr('x', 'closes ML-14'), getProperty: props({ 'ML-14': p }) });
    assert.equal(r.success, true);
  }
});

test('any blocking incident blocks, even if another referenced one is fine', async () => {
  const r = await handleMergeCheck(event, { ...base, pullRequest: pr('ML-1 ML-2'), getProperty: props({ 'ML-1': good, 'ML-2': bad }) });
  assert.equal(r.success, false);
  assert.match(r.message!, /ML-2/);
  assert.ok(!/ML-1:/.test(r.message!));
});

test('fails closed, without leaking details, when the PR or the incident cannot be read', async () => {
  const a = await handleMergeCheck(event, { ...base, pullRequest: async () => { throw new Error('secret token'); }, getProperty: props({}) });
  assert.equal(a.success, false);
  assert.match(a.message!, /re-?run/i);
  assert.ok(!a.message!.includes('secret'));
  const b = await handleMergeCheck(event, { ...base, pullRequest: pr('ML-14'), getProperty: async () => { throw new Error('boom'); } });
  assert.equal(b.success, false);
  assert.ok(!b.message!.includes('boom'));
});

test('a malformed event fails closed', async () => {
  const r = await handleMergeCheck({} as never, { ...base, pullRequest: pr('ML-1'), getProperty: props({}) });
  assert.equal(r.success, false);
});

test('manifest wires the merge check, its trigger and the documented scope', async () => {
  const { readFileSync } = await import('node:fs');
  const m = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  assert.match(m, /bitbucket:mergeCheck:\s*\n\s*- key: modelaudit-merge-check\s*\n\s*function: merge-check/);
  assert.match(m, /triggers:\s*\n\s*- on-code-pushed\s*\n\s*- on-merge/);
  assert.match(m, /- key: merge-check\s*\n\s*handler: mergeCheck\.check/);
  assert.match(m, /- read:pullrequest:bitbucket/);
  assert.match(readFileSync(new URL('../src/mergeCheck.ts', import.meta.url), 'utf8'), /export const check\b/);
});
