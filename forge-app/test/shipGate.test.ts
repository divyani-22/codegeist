import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shipDecision, handleGate } from '../src/gate/shipGate.ts';

const healthy = { severity: 'healthy', health: { score: 95 }, model_name: 'M', model_version: '1', root_cause_short: 'None detected', sla_checks: [] };
const broken = { ...healthy, severity: 'critical', health: { score: 40 }, root_cause_short: 'Android nulls', sla_checks: [{ name: 'Max null rate', passed: false, observed: 0.5, threshold: 0.02, detail: 'zip' }] };
const ok = { valid: true, entryCount: 3 };

test('ships only a healthy report with an intact ledger', () => {
  assert.equal(shipDecision({ report: healthy, ledger: ok }).decision, 'ship');
  assert.equal(shipDecision({ report: broken, ledger: ok }).decision, 'block');
  assert.equal(shipDecision({ report: healthy, ledger: { valid: false, entryCount: 3, brokenAt: 2 } }).decision, 'block');
});

test('no diagnosis yet means block with a clear reason, never a silent pass', () => {
  const d = shipDecision({ report: null, ledger: ok });
  assert.equal(d.decision, 'block');
  assert.match(d.reason, /no diagnostics/i);
});

const deps = {
  state: async () => ({ report: healthy }),
  ledger: async () => ok,
};

test('handler maps decisions to HTTP status: 200 ship, 409 block, 400 bad key, 502 on failure', async () => {
  const res = (r: { statusCode: number; body: string }) => ({ code: r.statusCode, body: JSON.parse(r.body) });
  assert.equal(res(await handleGate({ queryParameters: { issue: ['MI-3'] } }, deps)).code, 200);
  assert.equal(res(await handleGate({ queryParameters: { issue: ['MI-3'] } }, { ...deps, state: async () => ({ report: broken }) })).code, 409);
  assert.equal(res(await handleGate({ queryParameters: {} }, deps)).code, 400);
  assert.equal(res(await handleGate({ queryParameters: { issue: ['../etc'] } }, deps)).code, 400);
  const failed = res(await handleGate({ queryParameters: { issue: ['MI-3'] } }, { ...deps, state: async () => { throw new Error('boom'); } }));
  assert.equal(failed.code, 502);
  assert.ok(!JSON.stringify(failed.body).includes('boom'), 'internal error text must not leak');
});

test('response is JSON and never claims ship on failure', async () => {
  const r = await handleGate({ queryParameters: { issue: ['MI-3'] } }, { ...deps, ledger: async () => { throw new Error('x'); } });
  assert.equal(r.statusCode, 502);
  assert.equal(JSON.parse(r.body).decision, 'block');
  assert.equal(r.headers['Content-Type'][0], 'application/json');
});

test('manifest wires the web trigger to the exported handler', async () => {
  const { readFileSync } = await import('node:fs');
  const m = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  assert.match(m, /webtrigger:\s*\n\s*- key: modelaudit-ship-gate\s*\n\s*function: ship-gate/);
  assert.match(m, /- key: ship-gate\s*\n\s*handler: gateTrigger\.gate/);
  assert.match(readFileSync(new URL('../src/gateTrigger.ts', import.meta.url), 'utf8'), /export const gate\b/);
});
