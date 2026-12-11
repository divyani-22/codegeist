import type { FixComparison } from '../../../../src/types/diagnostics';
import { StatusLozenge } from './StatusLozenge';

const LABEL: Record<FixComparison['verdict'], { text: string; tone: 'success' | 'warning' | 'critical' | 'neutral' }> = {
  verified_fixed: { text: 'Verified fixed', tone: 'success' },
  improved_not_fixed: { text: 'Improved, not fixed', tone: 'warning' },
  not_fixed: { text: 'Not fixed', tone: 'critical' },
  not_comparable: { text: 'Not comparable', tone: 'neutral' },
  inconclusive: { text: 'Inconclusive', tone: 'neutral' },
};

/** Result of comparing a before-fix and an after-fix run on the same reference data and thresholds. */
export function FixResult({ result }: { result: FixComparison }) {
  const l = LABEL[result.verdict];
  return (
    <div className="ma-stack" style={{ gap: 8 }} role="status">
      <div className="ma-row">
        <StatusLozenge tone={l.tone}>{l.text}</StatusLozenge>
        <span className="ma-caption num">
          Precision {result.precision_before.toFixed(3)} to {result.precision_after.toFixed(3)} · SLA breaches {result.breaches_before} to {result.breaches_after}
        </span>
      </div>
      <ul className="ma-caption" style={{ margin: 0, paddingLeft: 'var(--ds-space-250)' }}>
        {result.reasons.map((r) => <li key={r}>{r}</li>)}
      </ul>
    </div>
  );
}
