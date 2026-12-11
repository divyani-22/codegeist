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
