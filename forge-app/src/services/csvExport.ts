/** Pure CSV helpers (no imports) shared by the UI and tests. Hardened against spreadsheet formula injection. */

const FORMULA_START = /^[=+\-@\t\r]/;

/** One CSV cell. Strings a spreadsheet would execute (=, +, -, @, tab, CR) get a leading apostrophe. */
export function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v);
  const s = FORMULA_START.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export interface LedgerCsvRow {
  index: number; timestamp: string; issueKey: string; actor: string; eventType: string;
  payloadHash: string; prevHash: string; entryHash: string;
}

const LEDGER_COLUMNS: (keyof LedgerCsvRow)[] = ['index', 'timestamp', 'issueKey', 'actor', 'eventType', 'payloadHash', 'prevHash', 'entryHash'];

export function ledgerCsv(rows: readonly LedgerCsvRow[]): string {
  return [LEDGER_COLUMNS.join(','), ...rows.map((r) => LEDGER_COLUMNS.map((c) => csvCell(r[c])).join(','))].join('\r\n');
}
