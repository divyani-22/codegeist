import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

test('the recorded self-test shown in the replay is exactly the committed benchmark result', () => {
  const recorded = read('../static/ui/src/api/fixtures/selftest.json');
  const bench = read('../../agent-backend/benchmarks/results.json');
  assert.deepEqual(recorded.faults, bench.faults);
  assert.deepEqual(recorded.controls, bench.controls);
  assert.equal(recorded.synthetic, true);
});
