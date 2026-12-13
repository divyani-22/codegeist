import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toServiceObject, handleConnectionChange, syncModels } from '../src/graph/connectorCore.ts';

const entry = {
  issueKey: 'ML-14',
  property: { severity: 'critical', healthScore: 41, slaBreaches: 2, incidentKind: 'null_spike', model: 'FraudShield v3', state: 'input-required', decision: '', topCause: 'Android app sends null zip codes', reportId: 'r1', updatedAt: '2026-12-10T10:00:00Z' },
};
const SITE = 'https://acme.atlassian.net';

test('a model becomes a documented software-service object with workspace-wide permissions', () => {
  const o: any = toServiceObject(entry, SITE, 7);
  assert.equal(o.schemaVersion, '2.0');
  assert.equal(o.id, 'modelaudit:fraudshield-v3');
  assert.equal(o.updateSequenceNumber, 7);
  assert.equal(o.displayName, 'FraudShield v3');
  assert.equal(o.url, `${SITE}/browse/ML-14`);
  assert.match(o.description, /critical/);
  assert.match(o.description, /41\/100/);
  assert.match(o.description, /Android app sends null zip codes/);
  assert.deepEqual(o.permissions, [{ accessControls: [{ principals: [{ type: 'ATLASSIAN_WORKSPACE' }] }] }]);
  assert.deepEqual(o['atlassian:software-service'].tags, ['critical', 'null_spike']);
  assert.equal(o['atlassian:software-service'].serviceType, 'ml-model');
  for (const k of ['createdAt', 'lastUpdatedAt']) assert.ok(!Number.isNaN(Date.parse(o[k])), k);
});

test('the object carries no training rows or user data, only the summary fields', () => {
  const o = JSON.stringify(toServiceObject(entry, SITE, 1));
  assert.ok(!/email|accountId|csv/i.test(o));
});

test('a missing or invalid updatedAt falls back to a valid timestamp, never NaN', () => {
  const o: any = toServiceObject({ ...entry, property: { ...entry.property, updatedAt: '' } }, SITE, 1);
  assert.ok(!Number.isNaN(Date.parse(o.createdAt)));
});

const mk = () => {
  const saved: Record<string, string> = {};
  const sent: any[] = [];
  return {
    saved, sent,
    deps: {
      saveConnection: async (id: string) => { saved.id = id; },
      clearConnection: async () => { delete saved.id; },
      connection: async () => saved.id ?? null,
      models: async () => [entry],
      siteUrl: async () => SITE,
      setObjects: async (objects: unknown[], connectionId: string) => { sent.push({ objects, connectionId }); return { success: true }; },
      nextSequence: async () => 5,
    },
  };
};

test('CREATED stores the connection id and ingests the current models', async () => {
  const t = mk();
  const r = await handleConnectionChange({ action: 'CREATED', name: 'n', connectionId: 'c-1' }, t.deps);
  assert.equal(r.success, true);
  assert.equal(t.saved.id, 'c-1');
  assert.equal(t.sent.length, 1);
  assert.equal(t.sent[0].connectionId, 'c-1');
  assert.equal(t.sent[0].objects.length, 1);
});

test('DELETED forgets the connection and ingests nothing (Atlassian deletes the data itself)', async () => {
  const t = mk();
  await handleConnectionChange({ action: 'CREATED', name: 'n', connectionId: 'c-1' }, t.deps);
  t.sent.length = 0;
  const r = await handleConnectionChange({ action: 'DELETED', name: 'n', connectionId: 'c-1' }, t.deps);
  assert.equal(r.success, true);
  assert.equal(t.saved.id, undefined);
  assert.equal(t.sent.length, 0);
});

test('a failing ingestion reports failure without leaking details', async () => {
  const t = mk();
  const r = await handleConnectionChange({ action: 'CREATED', name: 'n', connectionId: 'c-1' }, { ...t.deps, models: async () => { throw new Error('secret-detail'); } });
  assert.equal(r.success, false);
  assert.ok(!JSON.stringify(r).includes('secret-detail'));
});

test('sync is a no-op until a connection exists and skips an empty fleet', async () => {
  const t = mk();
  assert.deepEqual(await syncModels(t.deps), { synced: 0, reason: 'no connection' });
  t.saved.id = 'c-1';
  assert.deepEqual(await syncModels({ ...t.deps, models: async () => [] }), { synced: 0, reason: 'no models' });
  assert.equal(t.sent.length, 0);
  assert.equal((await syncModels(t.deps)).synced, 1);
});

test('a rejected setObjects surfaces as an error, so the failure is visible', async () => {
  const t = mk();
  t.saved.id = 'c-1';
  await assert.rejects(syncModels({ ...t.deps, setObjects: async () => ({ success: false, error: 'bad' }) }));
});

test('objects rejected by the Graph count as a failure even when the call itself succeeded', async () => {
  const t = mk();
  t.saved.id = 'c-1';
  await assert.rejects(syncModels({ ...t.deps, setObjects: async () => ({ success: true, results: { rejected: [{}] } }) }));
});
