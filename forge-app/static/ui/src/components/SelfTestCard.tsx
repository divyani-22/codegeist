import { useState } from 'react';
import type { SelfTestResult } from '../../../../src/types/diagnostics';
import type { Bridge } from '../api/forgeBridge';
import { StatusLozenge } from './StatusLozenge';

const KIND: Record<string, string> = {
  null_bug: 'Null-value bug in one cohort', null_bug_mild: 'Mild null-value bug', numeric_shift_in_cohort: 'Numeric shift in one cohort',
  numeric_shift_mild: 'Mild numeric shift', category_prior_shift: 'Category mix shift', new_category: 'Unseen category', control: 'Healthy control (no fault)',
};

/** Plants known faults in synthetic data and shows how many the real engine catches, including misses and false alarms. */
export function SelfTestCard({ bridge }: { bridge: Bridge }) {
  const [res, setRes] = useState<SelfTestResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    try { setErr(null); setRes(await bridge.call<SelfTestResult>('project.selftest')); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Self-test failed'); }
    setBusy(false);
  };
  const live = res?.seconds !== undefined;
  return (
    <section className="ma-card" aria-labelledby="st-h">
      <div className="ma-card__head">
        <h2 id="st-h">Detector self-test</h2>
        <span className="ma-caption">Plants known faults in synthetic data and checks the engine finds them</span>
        <button className="ma-btn ma-btn--sm" style={{ marginLeft: 'auto' }} onClick={run} disabled={busy}>
          {busy && <span className="ma-spinner" />}Run self-test
        </button>
      </div>
      <div className="ma-card__body ma-stack" style={{ gap: 8 }} aria-live="polite">
        {err && <div className="ma-banner ma-banner--critical" role="alert">{err}</div>}
        {!res && !err && <p className="ma-muted" style={{ margin: 0 }}>Not run yet. Healthy controls are included so false alarms show up too.</p>}
        {res && (
          <>
            <div className="ma-row" style={{ gap: 'var(--ds-space-100)' }}>
              <StatusLozenge tone={res.faults.detected === res.faults.n && res.controls.false_alarms === 0 ? 'success' : 'warning'}>
                {`${res.faults.detected} of ${res.faults.n} faults flagged`}
              </StatusLozenge>
              <span className="ma-caption">{res.faults.localized} localized to the planted cohort or feature · {res.controls.false_alarms} of {res.controls.n} healthy controls falsely flagged</span>
            </div>
            <div className="ma-table-wrap"><table className="ma-table">
              <caption className="ma-sr">Self-test results by fault type</caption>
              <thead><tr><th scope="col">Planted fault</th><th scope="col" className="num">Trials</th><th scope="col" className="num">Flagged</th><th scope="col" className="num">Localized</th></tr></thead>
              <tbody>{Object.entries(res.by_kind).map(([k, v]) => (
                <tr key={k}><td>{KIND[k] ?? k}</td><td className="num">{v.n}</td><td className="num">{v.flagged}</td><td className="num">{v.localized ?? '—'}</td></tr>))}</tbody>
            </table></div>
            <p className="ma-caption" style={{ margin: 0 }}>
              {live ? `Live run on the agent in ${res.seconds}s, ${res.trials_per_kind} trials per fault type.` : `Recorded benchmark, ${res.trials_per_kind} trials per fault type.`}
              {' '}Synthetic data from this project’s own generator: a regression guard, not independent validation.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
