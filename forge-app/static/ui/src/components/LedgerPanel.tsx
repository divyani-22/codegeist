import { useCallback, useEffect, useState } from 'react';
import type { LedgerViewResult, TamperDrillView } from '../../../../src/types/diagnostics';
import type { Bridge } from '../api/forgeBridge';
import { IconCheck, IconRefresh } from './Icons';
import { utcTime } from './format';
import { ledgerCsv } from '../../../../src/services/csvExport';
import { StatusLozenge } from './StatusLozenge';

export const shortHash = (h: string) => (h.length > 12 ? `${h.slice(0, 4)}...${h.slice(-4)}` : h);

export function LedgerPanel({ bridge }: { bridge: Bridge }) {
  const [data, setData] = useState<LedgerViewResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drill, setDrill] = useState<TamperDrillView | null>(null);
  const [drilling, setDrilling] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setErr(null);
      setData(await bridge.call<LedgerViewResult>('ledger.view'));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not read the ledger');
    }
    setBusy(false);
  }, [bridge]);
  useEffect(() => { void load(); }, [load]);
  const exportCsv = () => {
    if (!data) return;
    const url = URL.createObjectURL(new Blob([ledgerCsv(data.entries)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `modelaudit-ledger-${data.entries[0]?.issueKey ?? 'issue'}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const runDrill = async () => {
    setDrilling(true);
    try { setErr(null); setDrill(await bridge.call<TamperDrillView>('ledger.drill')); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not run the tamper drill'); }
    setDrilling(false);
  };

  const v = data?.verification;
  return (
    <div className="ma-stack" style={{ gap: 8 }}>
      <div className="ma-row">
        <h3 style={{ margin: 0 }}>Tamper-evident ledger</h3>
        {v && v.entryCount > 0 && (v.valid
          ? <StatusLozenge tone="success">Chain verified · SHA-256</StatusLozenge>
          : <StatusLozenge tone="critical">Chain broken</StatusLozenge>)}
        <button className="ma-btn ma-btn--sm" style={{ marginLeft: 'auto' }} onClick={load} disabled={busy}>
          {busy ? <span className="ma-spinner" /> : <IconRefresh />}Verify Integrity
        </button>
      </div>
      {err && <div className="ma-banner ma-banner--critical" role="alert">{err}</div>}
      {data && data.entries.length === 0 && <p className="ma-muted" style={{ margin: 0 }}>No ledger entries yet. Entries are written as diagnostics, approvals and remediation steps are observed.</p>}
      {v && v.entryCount > 0 && (
        <>
          <div className="ma-row" style={{ gap: 'var(--ds-space-100)' }}>
            <button className="ma-btn ma-btn--sm" onClick={runDrill} disabled={drilling}
              title="Edits one entry on an in-memory copy and re-verifies it. Stored data is never changed.">
              {drilling ? <span className="ma-spinner" /> : null}Run tamper drill
            </button>
            <button className="ma-btn ma-btn--sm" onClick={exportCsv} title="Downloads the entries shown below as CSV (formula-safe).">Export CSV</button>
            {drill?.ran && (
              <span className="ma-caption" role="status">
                {drill.detected
                  ? `Edited entry ${drill.tamperedIndex} on a copy: caught at entry ${drill.brokenAt} (${drill.reason}). Stored ledger untouched.`
                  : 'The edit was not detected. Investigate the verifier.'}
              </span>
            )}
          </div>
          <p className="ma-caption" style={{ margin: 0 }}>
            <IconCheck /> {v.entryCount} entries · head <span className="ma-mono">{shortHash(v.headHash)}</span> · checked {utcTime(v.verifiedAt)}
            {!v.valid && <> · first failure at entry {v.brokenAt}: {v.reason}</>}
          </p>
          <div className="ma-table-wrap"><table className="ma-table">
            <caption className="ma-sr">Audit ledger entries</caption>
            <thead><tr><th scope="col" className="num">#</th><th scope="col">Event</th><th scope="col">Actor</th><th scope="col">Hash</th><th scope="col">Prev</th></tr></thead>
            <tbody>{data!.entries.map((e) => (
              <tr key={e.index}>
                <td className="num">{e.index}</td>
                <td>{e.eventType.replace(/_/g, ' ').toLowerCase()}<div className="ma-caption num">{utcTime(e.timestamp)}</div></td>
                <td>{e.actor}</td>
                <td className="ma-mono" title={e.entryHash}>{shortHash(e.entryHash)}</td>
                <td className="ma-mono" title={e.prevHash}>{shortHash(e.prevHash)}</td>
              </tr>))}</tbody>
          </table></div>
        </>
      )}
    </div>
  );
}
