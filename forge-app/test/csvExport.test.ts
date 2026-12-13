import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csvCell, ledgerCsv } from '../src/services/csvExport.ts';

test('plain values pass through unquoted', () => {
  assert.equal(csvCell('hello'), 'hello');
  assert.equal(csvCell(42), '42');
});

test('commas, quotes and newlines are quoted and escaped', () => {
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('line1\nline2'), '"line1\nline2"');
});

test('cells that a spreadsheet would run as a formula are neutralised with a leading apostrophe', () => {
  for (const evil of ['=SUM(A1)', '+1+1', '-2+3', '@cmd', '\t=1', '\r=1']) {
    const out = csvCell(evil);
    assert.ok(out.replace(/^"/, '').startsWith("'"), `${JSON.stringify(evil)} -> ${out}`);
  }
});

test('a plain negative number stays a number', () => {
  assert.equal(csvCell(-5), '-5');
});

test('ledgerCsv has a header, one row per entry, CRLF line endings, and escapes hostile actors', () => {
  const rows = [
    { index: 0, timestamp: '2026-01-01T00:00:00Z', issueKey: 'ML-1', actor: '=HYPERLINK("http://x")', eventType: 'DIAGNOSTIC_RUN', payloadHash: 'a', prevHash: '0', entryHash: 'b' },
    { index: 1, timestamp: '2026-01-01T00:00:01Z', issueKey: 'ML-1', actor: 'ModelAudit', eventType: 'SLA_BREACH_DETECTED', payloadHash: 'c', prevHash: 'b', entryHash: 'd' },
  ];
  const csv = ledgerCsv(rows);
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'index,timestamp,issueKey,actor,eventType,payloadHash,prevHash,entryHash');
  assert.equal(lines.length, 3);
  assert.ok(lines[1].includes(`"'=HYPERLINK(""http://x"")"`), lines[1]);
  assert.ok(lines[2].includes('ModelAudit'));
});
