import type { DiagnosticReport } from '../../../../src/types/diagnostics';
import { HealthScoreRing } from './HealthScoreRing';
import { StatusLozenge } from './StatusLozenge';
import { severityLabel, severityTone } from './format';

export function Kpis({ report }: { report: DiagnosticReport }) {
  const breaches = report.sla_breaches;
  const noCause = report.slices.length === 0 && report.severity === 'healthy';
  return (
    <div className="ma-kpis" role="group" aria-label="Key metrics">
      <div className="ma-kpi">
        <HealthScoreRing score={report.health.score} />
        <div>
          <div className="ma-kpi__label">Health score</div>
          <div className="ma-kpi__value">{report.health.score}<span className="ma-muted" style={{ fontSize: 12, fontWeight: 400 }}>/100</span></div>
        </div>
      </div>
      <div className="ma-kpi" style={{ display: 'block' }}>
        <div className="ma-kpi__label">Primary root cause</div>
        <div className="ma-kpi__value ma-kpi__value--text" style={{ marginTop: 4, fontWeight: 600 }}>{report.root_cause_short}</div>
        <div className="ma-kpi__sub">{noCause ? 'All checks within SLA' : severityLabel(report.severity)}</div>
      </div>
      <div className="ma-kpi" style={{ display: 'block' }}>
        <div className="ma-kpi__label">Impacted traffic</div>
        <div className="ma-kpi__value">{report.impacted_traffic_pct.toFixed(1)}%</div>
        <div className="ma-kpi__sub">of production rows</div>
      </div>
      <div className="ma-kpi" style={{ display: 'block' }}>
        <div className="ma-kpi__label">Confluence SLA</div>
        <div className="ma-kpi__value">{breaches === 0 ? 'Passed' : `${breaches} breach${breaches === 1 ? '' : 'es'}`}</div>
        <div className="ma-kpi__sub"><StatusLozenge tone={severityTone(report.severity)}>{severityLabel(report.severity)}</StatusLozenge></div>
      </div>
    </div>
  );
}
