import { useCallback, useEffect, useState } from 'react';
import type { LedgerViewResult } from '../../../../src/types/diagnostics';
import type { Bridge } from '../api/forgeBridge';
import { IconCheck, IconRefresh } from './Icons';
import { utcTime } from './format';
import { StatusLozenge } from './StatusLozenge';

export const shortHash = (h: string) => (h.length > 12 ? `${h.slice(0, 4)}...${h.slice(-4)}` : h);

export function LedgerPanel({ bridge }: { bridge: Bridge }) {
  const [data, setData] = useState<LedgerViewResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
