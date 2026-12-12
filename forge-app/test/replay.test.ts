import assert from 'node:assert/strict';
import { test } from 'node:test';
import { previewBarText, shouldCallAgent } from '../static/ui/src/api/replay.ts';

test('replay build never calls an agent and says plainly that results are recorded samples', () => {
  assert.equal(shouldCallAgent(true), false);
  const t = previewBarText(true, undefined);
  assert.match(t, /recorded/i);
  assert.match(t, /not connected to Jira/i);
  assert.doesNotMatch(t, /local agent/i);
});

test('local preview still tries the local agent and keeps its existing wording', () => {
  assert.equal(shouldCallAgent(false), true);
  assert.match(previewBarText(false, undefined), /^Local preview \(data from the local agent or bundled fixtures\)\.$/);
  assert.match(previewBarText(false, 'https://x.example'), /https:\/\/x\.example/);
});

test('every agent fetch in preview.ts is guarded so the replay build never calls an agent', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../static/ui/src/api/preview.ts', import.meta.url), 'utf8');
  const fetches = [...src.matchAll(/fetch\(`\$\{AGENT\}/g)];
  assert.ok(fetches.length >= 4, 'expected the agent fetches to be present');
  for (const m of fetches) {
    const before = src.slice(Math.max(0, m.index! - 500), m.index!);
    const guards = [...before.matchAll(/(!?)shouldCallAgent\(IS_REPLAY\)([^\n]*)/g)];
    const g = guards[guards.length - 1];
    assert.ok(g, `unguarded agent fetch near: ${src.slice(m.index!, m.index! + 60)}`);
    const negatedEarlyExit = g[1] === '!' && /(return|throw)/.test(g[2]);
    const positiveWrap = g[1] === '' && /\{\s*$/.test(g[2]);
    assert.ok(negatedEarlyExit || positiveWrap, `guard looks inverted before: ${src.slice(m.index!, m.index! + 60)}`);
  }
});

test('the preview never hard-codes the agent as reachable', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../static/ui/src/api/preview.ts', import.meta.url), 'utf8');
  assert.ok(!/agent:\s*\{\s*reachable:\s*true/.test(src), 'agent.reachable must come from a real probe');
  assert.match(src, /no agent is called/i);
});
