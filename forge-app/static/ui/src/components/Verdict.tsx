import type { DiagnosticReport } from '../../../../src/types/diagnostics';
import { HealthScoreRing } from './HealthScoreRing';
import { StatusLozenge } from './StatusLozenge';
import { severityLabel, severityTone } from './format';

/**
 * The signature moment: one card that answers "how bad, why, and how much" before any evidence.
 * Severity tints the surface with Atlassian's semantic backgrounds, so it reads the same in light and dark.
 * `key` the component on report_id so the reveal plays once per new diagnosis, not on every poll.
 */
const KIND_LABEL: Record<string, string> = {
  data_shift_only: 'Inputs shifted, performance holds',
  performance_regression_only: 'Performance fell, inputs stable',
  data_and_performance: 'Inputs shifted and performance fell',
};

export function Verdict({ report, compact = false }: { report: DiagnosticReport; compact?: boolean }) {
  const healthy = report.severity === 'healthy';
  const breaches = report.sla_breaches;
  const checks = report.sla_checks.length;
  const ref = report.reference_metrics.precision;
  const prod = report.production_metrics.precision;
  const dropBad = !healthy && report.precision_drop_pct > 0;
  const noCohort = !healthy && report.slices.length === 0;
  return (
    <section className="ma-verdict ma-reveal" data-severity={report.severity} aria-label="Diagnosis verdict">
      <HealthScoreRing score={report.health.score} size={compact ? 56 : 64} />
      <div className="ma-verdict__head">
        <div className="ma-row" style={{ gap: 'var(--ds-space-075)' }}>
          <StatusLozenge tone={severityTone(report.severity)}>{severityLabel(report.severity)}</StatusLozenge>
          <span className="ma-caption num">Health {report.health.score}/100</span>
          {KIND_LABEL[report.incident_kind] && <span className="ma-caption" data-testid="incident-kind">{KIND_LABEL[report.incident_kind]}</span>}
        </div>
        <h3 className="ma-verdict__title">
          {healthy ? 'No action needed: every Model Card threshold holds'
            : <>Root cause: <span className="ma-verdict__cause">{report.root_cause_short}</span></>}
        </h3>
        {!compact && <p className="ma-verdict__line">{healthy ? `${report.model_name} ${report.model_version} passed all ${checks} SLA checks on ${report.n_production.toLocaleString()} production rows.` : report.root_cause}</p>}
      </div>
      <dl className="ma-facts ma-reveal">
        <div className={`ma-fact ${dropBad ? 'ma-fact--bad' : ''}`}>
          <dt>Precision</dt>
          <dd>{prod.toFixed(3)}<small>from {ref.toFixed(3)}{dropBad ? ` (−${report.precision_drop_pct.toFixed(1)}%)` : ''}</small></dd>
        </div>
        <div className="ma-fact">
          <dt>{noCohort ? 'Failing cohort' : 'Impacted traffic'}</dt>
          <dd>{noCohort ? <small style={{ marginLeft: 0 }}>None isolated</small> : healthy ? '0%' : `${report.impacted_traffic_pct.toFixed(1)}%`}{!noCohort && !healthy && <small>of production</small>}</dd>
        </div>
        <div className={`ma-fact ${breaches ? 'ma-fact--bad' : ''}`}>
          <dt>Model Card SLA</dt>
          <dd>{breaches === 0 ? 'All passed' : `${breaches} of ${checks} breached`}</dd>
        </div>
      </dl>
      {report.confidence && !compact && (
        <p className="ma-verdict__line ma-confidence" role="note">
          {report.confidence.verdict === 'insufficient_data'
            ? `Not enough data for a verdict on the precision drop. ${report.confidence.reason ?? ''}`
            : report.confidence.drop_ci_pp
              ? `Precision drop, 95% interval: ${report.confidence.drop_ci_pp[0].toFixed(1)} to ${report.confidence.drop_ci_pp[1].toFixed(1)} points. ${report.confidence.verdict === 'confirmed' ? 'Distinguishable from sampling noise.' : 'Could be sampling noise.'}${report.confidence.production_precision_ci ? ` Production precision ${prod.toFixed(3)}, 95% interval ${report.confidence.production_precision_ci[0].toFixed(3)} to ${report.confidence.production_precision_ci[1].toFixed(3)}.` : ''}`
              : ''}
        </p>
      )}
    </section>
  );
}

export function VerdictSkeleton() {
  return (
    <div className="ma-verdict" aria-hidden="true">
      <span className="ma-skel" style={{ width: 64, height: 64, borderRadius: '50%' }} />
      <div className="ma-stack" style={{ gap: 8 }}>
        <span className="ma-skel" style={{ width: 120, height: 16 }} />
        <span className="ma-skel" style={{ width: '70%', height: 20 }} />
        <span className="ma-skel" style={{ width: '90%', height: 14 }} />
      </div>
      <div className="ma-facts">
        {[0, 1, 2].map((i) => <span key={i} className="ma-skel" style={{ height: 52 }} />)}
      </div>
    </div>
  );
}
