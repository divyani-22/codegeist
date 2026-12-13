import type { FeatureDrift } from '../../../../src/types/diagnostics';

const color = (s: FeatureDrift['status']) => (s === 'critical' ? 'var(--ds-chart-danger)' : s === 'warning' ? 'var(--ds-chart-warning)' : 'var(--ds-chart-neutral)');
const WARN = 0.1;
const CRIT = 0.2;

/** Features ranked by PSI with the 0.10 / 0.20 industry thresholds drawn on the axis. Selecting one opens its distribution below. */
export function DriftRanking({ drift, selected, onSelect }: { drift: FeatureDrift[]; selected: string | null; onSelect: (feature: string) => void }) {
  const top = [...drift].sort((a, b) => b.psi - a.psi).slice(0, 8);
  const max = Math.max(0.3, ...top.map((d) => d.psi)) * 1.05;
  const at = (v: number) => `${(v / max) * 100}%`;
  return (
    <figure className="ma-viz" aria-label="Feature drift ranking">
      <figcaption className="ma-viz__head">
        <strong>Population Stability Index by feature</strong>
        <span className="ma-caption"> · below 0.10 stable, 0.10–0.20 moderate, above 0.20 major shift</span>
      </figcaption>
      <ul className="ma-rank">
        {top.map((d) => (
          <li key={d.feature}>
            <button type="button" className="ma-rank__row" aria-pressed={selected === d.feature} onClick={() => onSelect(d.feature)}
              aria-label={`${d.feature}: PSI ${d.psi.toFixed(3)}, ${d.status}. Show distribution.`}>
              <span className="ma-rank__name ma-mono ma-truncate" title={d.feature}>{d.feature}</span>
              <span className="ma-rank__track">
                <i className="ma-rank__tick" style={{ left: at(WARN) }} />
                <i className="ma-rank__tick" style={{ left: at(CRIT) }} />
                <span className="ma-rank__bar" style={{ width: at(Math.max(d.psi, 0.002)), background: color(d.status) }} />
              </span>
              <span className="ma-rank__value num">{d.psi.toFixed(3)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="ma-rank__axis" aria-hidden="true">
        <span style={{ left: at(WARN) }}>0.10</span><span style={{ left: at(CRIT) }}>0.20</span>
      </div>
    </figure>
  );
}
