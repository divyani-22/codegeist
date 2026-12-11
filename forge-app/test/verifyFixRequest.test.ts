import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_TOTAL_BYTES, parseVerifyFixRequest } from '../src/services/verifyFixRequest.ts';

const ok = { reference: 'a', production_before: 'b', production_after: 'c' };

test('accepts three CSV strings and fills defaults', () => {
  const r = parseVerifyFixRequest(ok);
  assert.equal(r.model_name, 'Uploaded model');
  assert.equal(r.min_precision, 0.9);
  assert.equal(r.max_psi, 0.2);
  assert.equal(r.max_null_rate, 0.02);
});

test('rejects a missing file by name', () => {
  assert.throws(() => parseVerifyFixRequest({ ...ok, production_after: undefined }), /production_after/);
  assert.throws(() => parseVerifyFixRequest({ ...ok, reference: 5 }), /reference/);
});

test('rejects payloads over the combined size cap', () => {
  const big = 'x'.repeat(Math.floor(MAX_TOTAL_BYTES / 2));
  assert.throws(() => parseVerifyFixRequest({ reference: big, production_before: big, production_after: 'y' }), /too large/i);
});

test('clamps names and ignores non-finite thresholds', () => {
  const r = parseVerifyFixRequest({ ...ok, model_name: 'n'.repeat(200), model_version: 'v'.repeat(50), min_precision: Number.NaN, max_psi: 0.3 });
  assert.equal(r.model_name.length, 80);
  assert.equal(r.model_version.length, 20);
  assert.equal(r.min_precision, 0.9);
  assert.equal(r.max_psi, 0.3);
});
