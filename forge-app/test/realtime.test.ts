import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHANNEL, notifyStateChange } from '../src/realtime/notify.ts';
import { shouldRefresh } from '../static/ui/src/api/liveRefresh.ts';

test('a state change publishes only the state name on the issue channel, nothing from the report', async () => {
  const sent: any[] = [];
  await notifyStateChange(async (ch: string, payload: unknown) => { sent.push([ch, payload]); return { eventId: '1' }; }, { state: 'input-required', report: { secret: 'x' } } as any);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], CHANNEL);
  assert.deepEqual(sent[0][1], { type: 'state', state: 'input-required' });
});

test('publishing can never fail the resolver: a throw or reported errors are swallowed', async () => {
  await notifyStateChange(async () => { throw new Error('realtime down'); }, { state: 'working' } as any);
  await notifyStateChange(async () => ({ eventId: null, errors: ['x'] }), { state: 'working' } as any);
});

test('the panel refreshes on a state event unless it is mid-action or the event is malformed', () => {
  assert.equal(shouldRefresh({ type: 'state', state: 'completed' }, false), true);
  assert.equal(shouldRefresh({ type: 'state', state: 'completed' }, true), false, 'own action in flight: the response will update the panel');
  for (const bad of [undefined, null, '', 'x', 5, {}, { type: 'other' }, { type: 'state' }, { type: 'state', state: 7 }]) {
    assert.equal(shouldRefresh(bad as any, false), false, JSON.stringify(bad));
  }
});

test('a JSON string payload is understood too (the bridge may deliver either form)', () => {
  assert.equal(shouldRefresh(JSON.stringify({ type: 'state', state: 'working' }), false), true);
  assert.equal(shouldRefresh('{not json', false), false);
});

test('the panel subscribes to the exact channel the resolvers publish on', async () => {
  const { readFileSync } = await import('node:fs');
  const view = readFileSync(new URL('../static/ui/src/views/IssuePanelView.tsx', import.meta.url), 'utf8');
  assert.ok(view.includes(`LIVE_CHANNEL = '${CHANNEL}'`));
  const idx = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
  assert.equal((idx.match(/notifyStateChange\(publish, st\)/g) ?? []).length, 2, 'diagnose and decide must both notify');
});
