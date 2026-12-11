import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GENESIS_HASH, buildEntry, computeEntryHash, shortHash, tamperDrill, verifyEntries } from '../src/services/auditLedgerCore.ts';
import type { LedgerEntry } from '../src/services/auditLedgerCore.ts';

function chainOf(n: number): LedgerEntry[] {
  const c: LedgerEntry[] = [];
  const types = ['DIAGNOSTIC_RUN', 'SLA_BREACH_DETECTED', 'HUMAN_APPROVAL_REQUESTED', 'REMEDIATION_APPROVED', 'SUBTASKS_CREATED', 'CONFLUENCE_UPDATED'] as const;
  for (let i = 0; i < n; i++) c.push(buildEntry(c, { issueKey: 'MI-3', actor: 'ModelAudit', eventType: types[i % 6], payload: { i }, timestamp: `2026-01-01T00:00:0${i}Z` }));
  return c;
}

test('genesis entry links to the all-zero hash and the entry hash follows the documented formula', () => {
  const [e] = chainOf(1);
  assert.equal(e.prevHash, GENESIS_HASH);
  assert.equal(GENESIS_HASH.length, 64);
  assert.equal(e.entryHash, computeEntryHash(e));
  assert.match(e.entryHash, /^[0-9a-f]{64}$/);
});

test('an intact chain verifies and reports its head', () => {
  const c = chainOf(6);
  const v = verifyEntries(c);
  assert.equal(v.valid, true);
  assert.equal(v.entryCount, 6);
  assert.equal(v.headHash, c[5].entryHash);
});

test('an empty chain is valid with the genesis head', () => {
  const v = verifyEntries([]);
  assert.deepEqual([v.valid, v.entryCount, v.headHash], [true, 0, GENESIS_HASH]);
});

test('mutating a single byte of any entry is detected', () => {
  const c = chainOf(5);
  const t = c.map((e) => ({ ...e }));
  t[2].actor = 'ModelAudiu'; // one character changed
  const v = verifyEntries(t);
  assert.equal(v.valid, false);
  assert.equal(v.brokenAt, 2);
});

test('rewriting an entry and its own hash still breaks the next link', () => {
  const t = chainOf(4).map((e) => ({ ...e }));
  t[1].payloadHash = 'f'.repeat(64);
  t[1].entryHash = computeEntryHash(t[1]);
  const v = verifyEntries(t);
  assert.equal(v.valid, false);
  assert.equal(v.brokenAt, 2);
});

test('removing or reordering entries is detected', () => {
  const c = chainOf(4);
  assert.equal(verifyEntries([c[0], c[2], c[3]]).valid, false);
  assert.equal(verifyEntries([c[1], c[0], c[2], c[3]]).valid, false);
});

test('shortHash shows first and last four characters', () => {
  assert.equal(shortHash('a94f' + '0'.repeat(56) + '3c12'), 'a94f...3c12');
});

test('tamper drill detects an in-memory edit at the edited entry and leaves the original chain untouched', () => {
  const c = chainOf(5);
  const before = JSON.stringify(c);
  const r = tamperDrill(c, 2);
  assert.equal(r.ran, true);
  assert.equal(r.detected, true);
  assert.equal(r.brokenAt, 2);
  assert.equal(r.originalValid, true);
  assert.equal(JSON.stringify(c), before, 'drill must not mutate the stored chain');
});

test('tamper drill on an empty chain does nothing and reports it', () => {
  const r = tamperDrill([]);
  assert.equal(r.ran, false);
  assert.equal(r.detected, false);
});

test('tamper drill reports a pre-existing break as originalValid=false', () => {
  const c = chainOf(4);
  c[1] = { ...c[1], actor: 'someone else' };
  assert.equal(tamperDrill(c, 3).originalValid, false);
});
