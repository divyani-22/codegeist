import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handlePageUpdated } from '../src/confluence/pageUpdatedCore.ts';
import { parseTitle } from '../src/services/modelCardParser.ts';

const ev = (over: Record<string, unknown> = {}) => ({
  eventType: 'avi:confluence:updated:page',
  content: { id: '123', type: 'page', status: 'current', title: 'Model Card: FraudShield v3' },
  ...over,
});
const badge = { found: true, issueKey: 'ML-14', property: { state: 'input-required', severity: 'critical' } };

const mk = (over: Record<string, unknown> = {}) => {
  const comments: [string, string][] = [];
  const notified: Record<string, number> = {};
  const deps = {
    now: () => 1_000_000_000,
    badge: async () => badge as any,
    lastNotified: async (k: string) => notified[k] ?? null,
    markNotified: async (k: string, t: number) => { notified[k] = t; },
    comment: async (k: string, text: string) => { comments.push([k, text]); },
    ...over,
  };
  return { comments, notified, deps };
};

test('editing the model card of an open incident posts one comment naming the page', async () => {
  const t = mk();
  const r = await handlePageUpdated(ev(), t.deps);
  assert.equal(r.action, 'commented');
  assert.equal(t.comments.length, 1);
  assert.equal(t.comments[0][0], 'ML-14');
  assert.match(t.comments[0][1], /FraudShield/);
  assert.match(t.comments[0][1], /re-run|re-analys|diagnos/i);
});

test('saves within the debounce window do not comment again', async () => {
  const t = mk();
  await handlePageUpdated(ev(), t.deps);
  const again = await handlePageUpdated(ev(), { ...t.deps, now: () => 1_000_000_000 + 5 * 60_000 });
  assert.equal(again.action, 'skipped');
  assert.equal(t.comments.length, 1);
  const later = await handlePageUpdated(ev(), { ...t.deps, now: () => 1_000_000_000 + 31 * 60_000 });
  assert.equal(later.action, 'commented');
});

test('ignores other pages, drafts, trashed pages, other events and malformed payloads', async () => {
  const t = mk();
  for (const e of [
    ev({ content: { id: '1', type: 'page', status: 'current', title: 'Meeting notes' } }),
    ev({ content: { id: '1', type: 'page', status: 'draft', title: 'Model Card: A v1' } }),
    ev({ content: { id: '1', type: 'page', status: 'trashed', title: 'Model Card: A v1' } }),
    ev({ content: { id: '1', type: 'blogpost', status: 'current', title: 'Model Card: A v1' } }),
    ev({ eventType: 'avi:confluence:created:page' }),
    {} as any, null as any, undefined as any,
  ]) assert.equal((await handlePageUpdated(e, t.deps)).action, 'skipped');
  assert.equal(t.comments.length, 0);
});

test('no incident, or an already completed one, means no comment', async () => {
  const none = mk({ badge: async () => ({ found: false }) });
  assert.equal((await handlePageUpdated(ev(), none.deps)).action, 'skipped');
  const done = mk({ badge: async () => ({ ...badge, property: { ...badge.property, state: 'completed' } }) });
  assert.equal((await handlePageUpdated(ev(), done.deps)).action, 'skipped');
  assert.equal(none.comments.length + done.comments.length, 0);
});

test('a failing dependency never throws out of the trigger and never leaks details', async () => {
  const t = mk({ comment: async () => { throw new Error('secret-detail'); } });
  const r = await handlePageUpdated(ev(), t.deps);
  assert.equal(r.action, 'error');
  assert.ok(!JSON.stringify(r).includes('secret-detail'));
  assert.equal(t.notified['ML-14'], undefined, 'a failed comment must not start the debounce window');
});

test('model-name rule stays identical to the card parser', async () => {
  for (const title of ['Model Card: FraudShield v3', 'Model Card: churn-guard v1.2', 'Model Card: x_y v2.0.1']) {
    const t = mk({ badge: async (n: string) => { assert.equal(n, parseTitle(title).modelName); return { found: false }; } });
    await handlePageUpdated(ev({ content: { id: '1', type: 'page', status: 'current', title } }), t.deps);
  }
});

test('the app\'s own edits (selfGenerated) never trigger a comment, because it appends changelog rows to Model Cards', async () => {
  const t = mk();
  const r = await handlePageUpdated(ev({ selfGenerated: true }), t.deps);
  assert.equal(r.action, 'skipped');
  assert.equal(t.comments.length, 0);
});
