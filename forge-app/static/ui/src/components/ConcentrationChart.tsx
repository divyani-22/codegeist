import type { SliceFailure } from '../../../../src/types/diagnostics';

/**
 * The root-cause picture in one glance: the top failing cohort's share of production traffic
 * next to its share of the model's excess errors. Both bars are 100% stacked.
 */
export function ConcentrationChart({ slice }: { slice: SliceFailure }) {
  const traffic = Math.min(100, Math.max(0, slice.traffic_pct));
  const errors = Math.min(100, Math.max(0, slice.error_concentration * 100));
  const ratio = traffic > 0 ? errors / traffic : 0;
  const rows = [
    { label: 'Share of production traffic', value: traffic },
    { label: 'Share of excess errors', value: errors, bad: true },
  ];
  return (
    <figure className="ma-viz" aria-label="Cohort concentration">
      <figcaption className="ma-viz__head">
        <strong>{traffic.toFixed(0)}% of traffic produces {errors.toFixed(0)}% of the excess errors</strong>
        {ratio >= 1.5 && <span className="ma-caption"> · {ratio.toFixed(1)}× over-represented</span>}
      </figcaption>
      <div className="ma-viz__rows">
        {rows.map((r) => (
          <div className="ma-conc" key={r.label}>
            <span className="ma-conc__label">{r.label}</span>
            <div className="ma-conc__track" role="img" aria-label={`${r.label}: ${r.value.toFixed(1)}% is the cohort ${slice.description}, the rest is other traffic`}>
              <span className={`ma-conc__seg ${r.bad ? 'is-bad' : 'is-focus'}`} style={{ width: `${r.value}%` }} />
            </div>
            <span className={`ma-conc__value num ${r.bad ? 'is-bad' : ''}`}>{r.value.toFixed(1)}%</span>
          </div>
        ))}
      </div>
      <p className="ma-caption ma-mono" style={{ margin: 0, overflowWrap: 'anywhere' }}>Cohort: {slice.description}</p>
    </figure>
  );
}
