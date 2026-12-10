import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseModelCard, parseTitle } from '../src/services/modelCardParser.ts';

// Same fixtures as agent-backend/tests/test_a2a_lifecycle.py::test_model_card_parser (parity of the two parsers).
test('parses SLA table like the Python parser', () => {
  const html = `<table><tbody>
    <tr><th>Min Precision</th><td>0.92</td></tr><tr><th>Max PSI</th><td>0.25</td></tr>
    <tr><th>Max Null Rate</th><td>2.5%</td></tr><tr><th>Owner</th><td>Fraud&nbsp;ML Team</td></tr>
    <tr><th>Previous Stable Version</th><td><strong>v2.3.1</strong></td></tr></tbody></table>`;
  const s = parseModelCard(html);
  assert.deepEqual([s.min_precision, s.max_psi, s.max_null_rate], [0.92, 0.25, 0.025]);
  assert.equal(s.owner, 'Fraud ML Team');
  assert.equal(s.previous_stable_version, 'v2.3.1');
});

test('defaults and percent handling', () => {
  assert.equal(parseModelCard('').min_precision, 0.9);
  assert.equal(parseModelCard('<tr><td>Min Precision</td><td>90%</td></tr>').min_precision, 0.9);
});

test('parses model name and version from the page title', () => {
  assert.deepEqual(parseTitle('Model Card: FraudShield v2.4 — Real-Time Transaction Classifier'), { modelName: 'FraudShield', modelVersion: 'v2.4' });
});
