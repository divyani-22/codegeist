import { useCallback, useEffect, useState } from 'react';
import type { ProjectOverview } from '../../../../src/types/diagnostics';
import type { Bridge } from '../api/forgeBridge';
import { ExternalLink, setPreviewMode } from '../components/ExternalLink';
import { HealthScoreRing } from '../components/HealthScoreRing';
import { IconAlert, IconRefresh } from '../components/Icons';
import { StatusLozenge } from '../components/StatusLozenge';
import { healthColor, severityLabel, severityTone } from '../components/format';

const GADGET_LOZENGE = { critical: 'Critical drift', warning: 'Moderate drift', healthy: 'Healthy' } as const;

function FleetBar({ models }: { models: ProjectOverview['models'] }) {
  const n = { critical: 0, warning: 0, healthy: 0, unchecked: 0 };
  models.forEach((m) => { if (m.severity === 'critical') n.critical++; else if (m.severity === 'warning') n.warning++; else if (m.severity === 'healthy') n.healthy++; else n.unchecked++; });
  const parts = [
    { k: 'critical', label: 'Critical', cls: 'ma-seg--red', v: n.critical },
    { k: 'warning', label: 'Moderate', cls: 'ma-seg--orange', v: n.warning },
    { k: 'healthy', label: 'Healthy', cls: 'ma-seg--green', v: n.healthy },
    { k: 'unchecked', label: 'Not checked', cls: 'ma-seg--grey', v: n.unchecked },
  ].filter((p) => p.v > 0);
  return (
    <div className="ma-fleetbar">
      <div className="ma-fleetbar__bar" role="img" aria-label={parts.map((p) => `${p.v} ${p.label.toLowerCase()}`).join(', ')}>
        {parts.map((p) => <span key={p.k} className={p.cls} style={{ flexGrow: p.v }} />)}
      </div>
      <ul className="ma-fleetbar__legend">{parts.map((p) => <li key={p.k}><span className={`ma-swatch ${p.cls}`} />{p.v} {p.label.toLowerCase()}</li>)}</ul>
    </div>
  );
}

export function DashboardGadgetView({ bridge }: { bridge: Bridge }) {
  const [ov, setOv] = useState<ProjectOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setPreviewMode(bridge.context.mode === 'preview'), [bridge]);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setErr(null);
      setOv(await bridge.call<ProjectOverview>('fleet.overview'));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load fleet health');
    }
    setBusy(false);
  }, [bridge]);
  useEffect(() => { void load(); }, [load]);

  const s = ov?.summary;
  return (
    <div className="ma-gadget">
      <div className="ma-gadget__top">
        <div style={{ display: 'grid', justifyItems: 'center', gap: 2 }}>
          {s?.meanHealth != null ? <HealthScoreRing score={s.meanHealth} size={56} />
            : s ? (
              <svg className="ma-ring" width={56} height={56} viewBox="0 0 56 56" role="img" aria-label="No health score yet">
                <circle className="ma-ring__track" cx="28" cy="28" r="25" fill="none" strokeWidth="6" />
                <text className="ma-ring__label" x="50%" y="50%" textAnchor="middle" dominantBaseline="central" fontSize="17" aria-hidden="true">—</text>
              </svg>
            ) : <span className="ma-skel" style={{ width: 56, height: 56, borderRadius: '50%' }} />}
          <span className="ma-caption">Mean health</span>
        </div>
        <dl className="ma-gadget__stats ma-grow">
          <div className={`ma-gadget__stat ${s && s.activeBreaches > 0 ? 'ma-gadget__stat--red' : 'ma-gadget__stat--green'}`}><dt>SLA breaches</dt><dd className={s && s.activeBreaches > 0 ? 'is-bad' : ''}>{s ? s.activeBreaches : '—'}</dd></div>
          <div className="ma-gadget__stat ma-gadget__stat--purple"><dt>Open drift tickets</dt><dd>{s ? s.openDriftTickets : '—'}</dd></div>
        </dl>
        <button className="ma-btn ma-btn--subtle ma-btn--icon" onClick={load} disabled={busy} aria-label="Refresh fleet health">
          {busy ? <span className="ma-spinner" /> : <IconRefresh />}
        </button>
      </div>

      {err && <div className="ma-banner ma-banner--critical" role="alert"><div className="ma-row"><IconAlert />{err}</div></div>}
      {!ov && !err && <div className="ma-stack" style={{ gap: 'var(--ds-space-100)' }} aria-busy="true" aria-label="Loading fleet health">{[0, 1, 2].map((i) => <span key={i} className="ma-skel" style={{ height: 40 }} />)}</div>}

      {ov && ov.models.length === 0 && (
        <div className="ma-empty">
          <h3>No monitored models yet</h3>
          <p style={{ margin: 0 }}>Open the ModelAudit page in a Jira project and choose <strong>Seed Demo Workspace</strong>, or add a Confluence page titled “Model Card: &lt;name&gt; &lt;version&gt;”.</p>
        </div>
      )}

      {ov && ov.models.length > 0 && <FleetBar models={ov.models} />}

      {ov && ov.models.length > 0 && (
        <ul className="ma-gadget__list" aria-label="Models">
          {ov.models.map((m) => {
            const sev = m.severity;
            const tone = severityTone(sev);
            return (
              <li key={m.pageId} className="ma-gadget__item">
                <div style={{ minWidth: 0 }}>
                  <div className="ma-truncate" style={{ fontWeight: 600 }}>{m.modelName} <span className="ma-pill">{m.modelVersion}</span></div>
                  <div className="ma-row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    {m.healthScore === null ? <span className="ma-caption">Not checked</span> : (
                      <><span className="ma-minibar" role="img" aria-label={`Health ${m.healthScore} of 100`}><span style={{ width: `${m.healthScore}%`, background: healthColor(m.healthScore) }} /></span>
                        <span className="num ma-caption">{m.healthScore}</span></>)}
                  </div>
                  <div className="ma-caption">{m.openIssues.length === 0 ? 'No open ticket' : m.openIssues.slice(0, 2).map((i, n) => (
                    <span key={i.key}>{n > 0 && ', '}<ExternalLink href={i.url}>{i.key}</ExternalLink></span>))}</div>
                </div>
                <StatusLozenge tone={tone}>{sev ? GADGET_LOZENGE[sev] : severityLabel(sev)}</StatusLozenge>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
