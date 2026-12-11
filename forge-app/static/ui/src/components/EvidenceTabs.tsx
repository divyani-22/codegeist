import { useLayoutEffect, useRef, useState } from 'react';
import type { AuditEntry, DiagnosticReport } from '../../../../src/types/diagnostics';
import type { Bridge } from '../api/forgeBridge';
import { LedgerPanel } from './LedgerPanel';
import { ReceiptPanel } from './ReceiptPanel';
import { AuditTimeline } from './AuditTimeline';
import { DriftTable } from './DriftTable';
import { SlaComplianceBar } from './SlaComplianceBar';
import { ConcentrationChart } from './ConcentrationChart';
import { DriftRanking } from './DriftRanking';
import { TimelineChart } from './TimelineChart';
import { PillarChart } from './PillarChart';
import { SliceFailureChart } from './SliceFailureChart';
import { healthText, pct } from './format';

type Tab = 'slices' | 'time' | 'drift' | 'sla';

export function EvidenceTabs({ report, audit, bridge }: { report: DiagnosticReport; audit: AuditEntry[]; bridge?: Bridge }) {
  const [tab, setTab] = useState<Tab>('slices');
  const [openFeature, setOpenFeature] = useState<string | null>(report.feature_drift[0] && report.feature_drift[0].status !== 'healthy' ? report.feature_drift[0].feature : null);
  const tabs: [Tab, string][] = [['slices', 'Failing slices'], ...(report.timeline && report.timeline.points.filter((p) => p.precision !== null).length >= 2 ? ([['time', 'Over time']] as [Tab, string][]) : []), ['drift', 'Feature drift'], ['sla', 'SLA & audit log']];
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const ink = useRef<HTMLSpanElement>(null);
  // Sliding indicator: measured from the selected tab, animated with transform only (composited).
  useLayoutEffect(() => {
    const place = () => {
      const el = refs.current[tab];
      if (el && ink.current) ink.current.style.transform = `translateX(${el.offsetLeft}px) scaleX(${el.offsetWidth})`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [tab]);
  const go = (t: Tab) => { setTab(t); refs.current[t]?.focus(); };
  const onKey = (e: React.KeyboardEvent) => {
    const i = tabs.findIndex(([t]) => t === tab);
    const next = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i + tabs.length - 1) % tabs.length
      : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1;
    if (next >= 0) { e.preventDefault(); go(tabs[next][0]); }
  };
  return (
    <div>
      <div className="ma-tabs" role="tablist" aria-label="Evidence" onKeyDown={onKey}>
        {tabs.map(([id, label]) => (
          <button key={id} ref={(el) => { refs.current[id] = el; }} role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`} tabIndex={tab === id ? 0 : -1}
            className="ma-tab" onClick={() => setTab(id)}>{label}</button>
        ))}
        <span ref={ink} className="ma-tabs__ink" aria-hidden="true" />
      </div>
      <div key={tab} role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="ma-tabpanel" tabIndex={0}>
        {tab === 'slices' && (
          <div className="ma-stack" style={{ gap: 16 }}>
            {report.slices[0] && <ConcentrationChart slice={report.slices[0]} />}
            <SliceFailureChart slices={report.slices} />
          </div>
        )}
        {tab === 'time' && report.timeline && <TimelineChart timeline={report.timeline} />}
        {tab === 'drift' && (
          <div className="ma-stack" style={{ gap: 16 }}>
            <DriftRanking drift={report.feature_drift} selected={openFeature} onSelect={(f) => setOpenFeature(openFeature === f ? null : f)} />
            <DriftTable drift={report.feature_drift} open={openFeature} setOpen={setOpenFeature} />
          </div>
        )}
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
              <PillarChart pillars={report.health.pillars} />
              <div className="ma-table-wrap"><table className="ma-table">
                <caption className="ma-sr">Health score pillars</caption>
                <thead><tr><th scope="col">Pillar</th><th scope="col" className="num">Weight</th><th scope="col" className="num">Points</th><th scope="col" className="num">Deduction</th><th scope="col">Basis</th></tr></thead>
                <tbody>{report.health.pillars.map((p) => (
                  <tr key={p.name}>
                    <td style={{ fontWeight: 600 }}>{p.name}</td><td className="num">{p.weight}%</td>
                    <td className="num" style={{ color: healthText(p.score * 100), fontWeight: 600 }}>{p.points.toFixed(1)}</td>
                    <td className="num">{p.deduction > 0.05 ? `−${p.deduction.toFixed(1)}` : '0.0'}</td>
                    <td className="ma-muted">{p.detail}</td>
                  </tr>))}</tbody>
              </table></div>
            </section>
            <section>
              <h3 style={{ marginBottom: 8 }}>Audit trail</h3>
              <AuditTimeline entries={audit} />
            </section>
            {report.receipt && <section><ReceiptPanel receipt={report.receipt} /></section>}
            {bridge && <section><LedgerPanel bridge={bridge} /></section>}
          </div>
        )}
      </div>
    </div>
  );
}
