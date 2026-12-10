import { useState } from 'react';
import type { AuditEntry, DiagnosticReport } from '../../../../src/types/diagnostics';
import type { Bridge } from '../api/forgeBridge';
import { LedgerPanel } from './LedgerPanel';
import { AuditTimeline } from './AuditTimeline';
import { DriftTable } from './DriftTable';
import { SlaComplianceBar } from './SlaComplianceBar';
import { SliceFailureChart } from './SliceFailureChart';
import { healthColor, pct } from './format';

type Tab = 'slices' | 'drift' | 'sla';

export function EvidenceTabs({ report, audit, bridge }: { report: DiagnosticReport; audit: AuditEntry[]; bridge?: Bridge }) {
  const [tab, setTab] = useState<Tab>('slices');
  const tabs: [Tab, string][] = [['slices', 'Failing slices'], ['drift', 'Feature drift'], ['sla', 'SLA & audit log']];
  const onKey = (e: React.KeyboardEvent) => {
    const i = tabs.findIndex(([t]) => t === tab);
    if (e.key === 'ArrowRight') setTab(tabs[(i + 1) % tabs.length][0]);
    if (e.key === 'ArrowLeft') setTab(tabs[(i + tabs.length - 1) % tabs.length][0]);
  };
  return (
    <div>
      <div className="ma-tabs" role="tablist" aria-label="Evidence" onKeyDown={onKey}>
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`} tabIndex={tab === id ? 0 : -1}
            className="ma-tab" onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} style={{ paddingTop: 16 }}>
        {tab === 'slices' && <SliceFailureChart slices={report.slices} />}
        {tab === 'drift' && <DriftTable drift={report.feature_drift} />}
        {tab === 'sla' && (
          <div className="ma-stack" style={{ gap: 20 }}>
            <section>
              <h3 style={{ marginBottom: 4 }}>Confluence Model Card vs observed production</h3>
              <SlaComplianceBar checks={report.sla_checks} />
              <p className="ma-caption" style={{ margin: '8px 0 0' }}>
                Reference precision {report.reference_metrics.precision.toFixed(3)} → production {report.production_metrics.precision.toFixed(3)} ·
                recall {pct(report.reference_metrics.recall)} → {pct(report.production_metrics.recall)} · {report.n_production.toLocaleString()} production rows
              </p>
            </section>
            <section>
              <h3 style={{ marginBottom: 8 }}>How the health score is built</h3>
              <div className="ma-table-wrap"><table className="ma-table">
                <caption className="ma-sr">Health score pillars</caption>
                <thead><tr><th scope="col">Pillar</th><th scope="col" className="num">Weight</th><th scope="col" className="num">Points</th><th scope="col" className="num">Deduction</th><th scope="col">Basis</th></tr></thead>
                <tbody>{report.health.pillars.map((p) => (
                  <tr key={p.name}>
                    <td style={{ fontWeight: 600 }}>{p.name}</td><td className="num">{p.weight}%</td>
                    <td className="num" style={{ color: healthColor(p.score * 100) }}>{p.points.toFixed(1)}</td>
                    <td className="num">{p.deduction > 0.05 ? `−${p.deduction.toFixed(1)}` : '0.0'}</td>
                    <td className="ma-muted">{p.detail}</td>
                  </tr>))}</tbody>
              </table></div>
            </section>
            <section>
              <h3 style={{ marginBottom: 8 }}>Audit trail</h3>
              <AuditTimeline entries={audit} />
            </section>
            {bridge && <section><LedgerPanel bridge={bridge} /></section>}
          </div>
        )}
      </div>
    </div>
  );
}
