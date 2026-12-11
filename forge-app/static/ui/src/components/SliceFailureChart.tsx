import type { SliceFailure } from '../../../../src/types/diagnostics';
import { pct } from './format';

const BASE = 'var(--ds-chart-neutral)';
const PROD = 'var(--ds-chart-danger)';

export function SliceFailureChart({ slices }: { slices: SliceFailure[] }) {
  if (!slices.length) {
    return <div className="ma-banner ma-banner--success">No cohort fails significantly more often than the reference baseline.</div>;
  }
  const max = Math.max(...slices.flatMap((s) => [s.error_rate, s.baseline_error_rate])) * 1.15;
  return (
    <div className="ma-stack" style={{ gap: 12 }}>
      {slices.length > 1 && (<>
      <div className="ma-legend">
        <span><i className="ma-swatch" style={{ background: BASE }} />Baseline error rate</span>
        <span><i className="ma-swatch" style={{ background: PROD }} />Production error rate</span>
      </div>
      <div style={{ display: 'grid', gap: 12 }}>
        {slices.map((s) => (
          <div key={s.description}>
            <div className="ma-mono" style={{ marginBottom: 2, overflowWrap: 'anywhere' }}>{s.description}</div>
            <svg width="100%" height="34" role="img"
              aria-label={`${s.description}: error rate ${pct(s.baseline_error_rate)} baseline versus ${pct(s.error_rate)} in production`}>
              <rect x="0" y="2" height="12" rx="2" style={{ fill: BASE }} width={`${(s.baseline_error_rate / max) * 82}%`} />
              <text className="ma-chart-text" x={`${(s.baseline_error_rate / max) * 82 + 1.5}%`} y="12">{pct(s.baseline_error_rate)}</text>
              <rect x="0" y="18" height="12" rx="2" style={{ fill: PROD }} width={`${(s.error_rate / max) * 82}%`} />
              <text className="ma-chart-text ma-chart-text--bad" x={`${(s.error_rate / max) * 82 + 1.5}%`} y="28">{pct(s.error_rate)}</text>
            </svg>
          </div>
        ))}
      </div>
      </>)}
      <div className="ma-table-wrap">
        <table className="ma-table">
          <caption className="ma-sr">Ranked failing cohorts</caption>
          <thead><tr>
            <th scope="col" className="num">#</th><th scope="col">Cohort</th><th scope="col" className="num">Traffic</th>
            <th scope="col" className="num">Precision</th><th scope="col" className="num">Error share</th>
          </tr></thead>
          <tbody>
            {slices.map((s, i) => (
              <tr key={s.description}>
                <td className="num ma-muted">{i + 1}</td>
                <td className="ma-mono" style={{ overflowWrap: 'anywhere' }}>{s.description}</td>
                <td className="num">{s.traffic_pct.toFixed(1)}%</td>
                <td className="num">{s.precision === null ? '—' : s.precision.toFixed(2)}{s.baseline_precision !== null && <span className="ma-caption"> vs {s.baseline_precision.toFixed(2)}</span>}</td>
                <td className="num"><strong>{(s.error_concentration * 100).toFixed(0)}%</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ma-caption" style={{ margin: 0 }}>Error share is the portion of the model’s excess errors (above the reference baseline) that this cohort explains, after removing rows already explained by higher-ranked cohorts.</p>
    </div>
  );
}
