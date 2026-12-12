import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bylineProps, handleByline, _modelNameOf } from '../src/byline/bylineCore.ts';
import { parseTitle } from '../src/services/modelCardParser.ts';

const prop = { severity: 'critical', healthScore: 41, slaBreaches: 2, model: 'FraudShield v2.4', state: 'input-required', decision: '', topCause: 'Android 14 nulls' };

test('badge title shows severity and health; tooltip names the cause and states it is a summary', () => {
  const b = bylineProps({ found: true, issueKey: 'ML-14', property: prop });
  assert.equal(b.title, 'ModelAudit: critical 41/100');
  assert.match(b.tooltip, /Android 14 nulls/);
  assert.match(b.tooltip, /ML-14/);
});

test('healthy and not-analysed states are plain, never alarming', () => {
  assert.equal(bylineProps({ found: true, issueKey: 'ML-1', property: { ...prop, severity: 'healthy', healthScore: 96 } }).title, 'ModelAudit: healthy 96/100');
  assert.equal(bylineProps({ found: false }).title, 'ModelAudit: no analysis yet');
});

test('pages that are not Model Cards get a neutral label', () => {
  const r = bylineProps(null);
  assert.equal(r.title, 'ModelAudit');
  assert.match(r.tooltip, /not a Model Card/i);
});

test('handler reads the page title, asks the backend by model name and never throws', async () => {
  const seen: string[] = [];
  const deps = {
    pageTitle: async (id: string) => { seen.push(`page:${id}`); return 'Model Card: FraudShield v2.4 — Production'; },
    badge: async (name: string) => { seen.push(`badge:${name}`); return { found: true, issueKey: 'ML-14', property: prop }; },
  };
  const ok = await handleByline({ extension: { content: { id: '4242' } } }, deps);
  assert.equal(ok.title, 'ModelAudit: critical 41/100');
  assert.deepEqual(seen, ['page:4242', 'badge:FraudShield']);

  const other = await handleByline({ extension: { content: { id: '7' } } }, { ...deps, pageTitle: async () => 'Team lunch notes' });
  assert.equal(other.title, 'ModelAudit');

  const boom = await handleByline({ extension: { content: { id: '7' } } }, { ...deps, badge: async () => { throw new Error('secret detail'); } });
  assert.equal(boom.title, 'ModelAudit: unavailable');
  assert.ok(!JSON.stringify(boom).includes('secret detail'));

  assert.equal((await handleByline({}, deps)).title, 'ModelAudit');
  assert.equal((await handleByline({ extension: { content: { id: '../x' } } }, deps)).title, 'ModelAudit');
});

test('manifest declares the entity property and the byline and wires their functions', async () => {
  const { readFileSync } = await import('node:fs');
  const m = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  assert.match(m, /jira:entityProperty:\s*\n\s*- key: modelaudit-issue-property/);
  assert.match(m, /confluence:contentBylineItem:\s*\n\s*- key: modelaudit-model-card-byline/);
  assert.match(m, /dynamicProperties:\s*\n\s*function: byline-props/);
  assert.match(m, /- key: byline-props\s*\n\s*handler: bylineProps\.props/);
  assert.match(readFileSync(new URL('../src/bylineProps.ts', import.meta.url), 'utf8'), /export const props\b/);
});

test('model-name extraction equals the Model Card parser on real title shapes', () => {
  for (const t of ['Model Card: FraudShield v2.4 — Production', 'Model Card: churn_guard v1', 'Model Card: X v10.2.1', 'Other page']) {
    assert.equal(_modelNameOf(t), parseTitle(t).modelName, t);
  }
});
