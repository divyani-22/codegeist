import type { FeatureDrift } from '../../../../src/types/diagnostics';
import { pct } from './format';

const REF = 'var(--ds-chart-neutral)';
const PROD = 'var(--ds-chart-brand)';

export function Histogram({ d }: { d: FeatureDrift }) {
  const max = Math.max(0.0001, ...d.reference_hist, ...d.production_hist);
  const legend = (
    <div className="ma-legend" style={{ marginBottom: 8 }}>
      <span><i className="ma-swatch" style={{ background: REF }} />Reference</span>
      <span><i className="ma-swatch" style={{ background: PROD }} />Production</span>
    </div>
  );
  if (d.kind === 'categorical') {
    return (
      <div>
        {legend}
        <div style={{ display: 'grid', gap: 6 }} role="img" aria-label={`Category share of ${d.feature}, reference versus production`}>
          {d.hist_labels.map((label, i) => (
            <div key={label} style={{ display: 'grid', gridTemplateColumns: 'minmax(70px,120px) 1fr', gap: 8, alignItems: 'center' }}>
              <span className="ma-caption" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={label}>{label}</span>
              <svg width="100%" height="16" aria-hidden>
                <rect x="0" y="1" height="6" rx="1" style={{ fill: REF }} width={`${(d.reference_hist[i] / max) * 72}%`} />
                <rect x="0" y="9" height="6" rx="1" style={{ fill: PROD }} width={`${(d.production_hist[i] / max) * 72}%`} />
                <text x={`${Math.max(d.reference_hist[i], d.production_hist[i]) / max * 72 + 1}%`} y="12" className="ma-chart-text">
                  {pct(d.reference_hist[i], 0)} → {pct(d.production_hist[i], 0)}
                </text>
              </svg>
            </div>
          ))}
        </div>
      </div>
    );
  }
  const n = d.hist_labels.length;
  const H = 80;
  return (
    <div>
      {legend}
      <svg width="100%" height={H + 16} viewBox={`0 0 ${n * 20} ${H + 16}`} preserveAspectRatio="none" role="img"
        aria-label={`Distribution of ${d.feature}, reference versus production`}>
        {d.hist_labels.map((label, i) => (
          <g key={label}>
            <title>{`${label}: reference ${pct(d.reference_hist[i])}, production ${pct(d.production_hist[i])}`}</title>
            <rect x={i * 20 + 2} width="7" rx="1" style={{ fill: REF }} y={H - (d.reference_hist[i] / max) * H} height={(d.reference_hist[i] / max) * H} />
            <rect x={i * 20 + 10} width="7" rx="1" style={{ fill: PROD }} y={H - (d.production_hist[i] / max) * H} height={(d.production_hist[i] / max) * H} />
          </g>
        ))}
        <line x1="0" x2={n * 20} y1={H + 0.5} y2={H + 0.5} style={{ stroke: 'var(--ds-border-bold)' }} />
      </svg>
      <div className="ma-row ma-caption" style={{ justifyContent: 'space-between' }}>
        <span>{d.hist_labels[0]}</span><span>{d.hist_labels[n - 1]}</span>
      </div>
    </div>
  );
}
