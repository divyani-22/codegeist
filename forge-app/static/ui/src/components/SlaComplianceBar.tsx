import type { SlaCheck } from '../../../../src/types/diagnostics';
import { StatusLozenge } from './StatusLozenge';

const fmt = (c: SlaCheck, v: number) => (c.name.includes('null') ? `${(v * 100).toFixed(1)}%` : v.toFixed(3));

export function SlaComplianceBar({ checks }: { checks: SlaCheck[] }) {
  return (
    <div>
      {checks.map((c) => {
        const scaleMax = c.comparator === '>=' ? 1 : Math.max(c.observed, c.threshold) * 1.3 || 1;
        const w = Math.min(100, (c.observed / scaleMax) * 100);
        const mark = Math.min(100, (c.threshold / scaleMax) * 100);
        return (
          <div className="ma-sla" key={c.name}>
            <div>
              <div style={{ fontWeight: 600 }}>{c.name}</div>
              <div className="ma-caption">Model Card: {c.comparator} {fmt(c, c.threshold)}</div>
            </div>
            <div className="ma-gauge" role="img" aria-label={`${c.name}: observed ${fmt(c, c.observed)}, threshold ${c.comparator} ${fmt(c, c.threshold)}`}>
              <div className="ma-gauge__fill" style={{ width: `${w}%`, background: c.passed ? 'var(--ds-chart-success)' : 'var(--ds-chart-danger)' }} />
              <div className="ma-gauge__mark" style={{ left: `calc(${mark}% - 1px)` }} />
            </div>
            <div className="ma-row" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <span className="num" style={{ fontWeight: 600 }}>{fmt(c, c.observed)}</span>
              <StatusLozenge tone={c.passed ? 'success' : 'critical'}>{c.passed ? 'Passed' : 'SLA breached'}</StatusLozenge>
            </div>
          </div>
        );
      })}
    </div>
  );
}
