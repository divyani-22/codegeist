import { useCallback, useEffect, useRef, useState } from 'react';
import type { CsvRequest, DiagnosticReport, MonitoredModel, ProjectOverview, SeedResult } from '../../../../src/types/diagnostics';
import type { Bridge } from '../api/forgeBridge';
import { IntegrationsBar } from '../components/IntegrationsBar';
import { EvidenceTabs } from '../components/EvidenceTabs';
import { ExternalLink, setPreviewMode } from '../components/ExternalLink';
import { IconAlert, IconCheck, IconClose, IconFile, IconPlus, IconUpload } from '../components/Icons';
import { Kpis } from '../components/Kpis';
import { StatusLozenge } from '../components/StatusLozenge';
import { healthColor, severityLabel, severityTone, utcStamp } from '../components/format';

const MAX_BYTES = 2 * 1024 * 1024;

function Drawer({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="ma-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="ma-drawer" role="dialog" aria-modal="true" aria-label={title}>
        <div className="ma-drawer__head">
          <div className="ma-grow"><h2>{title}</h2>{subtitle && <div className="ma-caption">{subtitle}</div>}</div>
          <button className="ma-btn ma-btn--subtle" onClick={onClose} aria-label="Close"><IconClose /></button>
        </div>
        <div className="ma-drawer__body">{children}</div>
      </aside>
    </div>
  );
}

function ModelDrawer({ bridge, model, onClose }: { bridge: Bridge; model: MonitoredModel; onClose: () => void }) {
  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!model.scenarioId) return;
    bridge.call<DiagnosticReport>('project.scenarioReport', { id: model.scenarioId }).then(setReport).catch((e: Error) => setErr(e.message));
  }, [bridge, model.scenarioId]);
  return (
    <Drawer title={`${model.modelName} ${model.modelVersion}`} subtitle="Latest check against its Model Card" onClose={onClose}>
      {!model.scenarioId && <div className="ma-banner ma-banner--info">No reference and production datasets are connected for this model yet. Use <strong>Upload CSV Check</strong> to run an ad-hoc analysis.</div>}
      {err && <div className="ma-banner ma-banner--critical" role="alert">{err}</div>}
      {model.scenarioId && !report && !err && <p className="ma-muted" aria-busy="true">Loading analysis…</p>}
      {report && <div className="ma-stack"><Kpis report={report} /><EvidenceTabs report={report} audit={[]} /></div>}
      <p className="ma-caption" style={{ marginTop: 16 }}>Model Card: <ExternalLink href={model.url}>{model.title}</ExternalLink></p>
    </Drawer>
  );
}

function FileDrop({ label, file, onFile }: { label: string; file: File | null; onFile: (f: File) => void }) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div>
      <div className="ma-label" style={{ marginBottom: 4 }}>{label}</div>
      <div className={`ma-drop ${over ? 'is-over' : ''} ${file ? 'is-set' : ''}`} role="button" tabIndex={0}
        onClick={() => input.current?.click()} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
        {file ? <span><IconFile /> {file.name} <span className="ma-caption">({(file.size / 1024).toFixed(0)} KB)</span></span>
              : <span><IconUpload /> Drop a CSV here or click to browse</span>}
        <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      </div>
    </div>
  );
}

function CsvDrawer({ bridge, onClose }: { bridge: Bridge; onClose: () => void }) {
  const [ref, setRef] = useState<File | null>(null);
  const [prod, setProd] = useState<File | null>(null);
  const [form, setForm] = useState({ model_name: 'Uploaded model', model_version: 'custom', min_precision: '0.90', max_psi: '0.20', max_null_rate: '0.02' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [report, setReport] = useState<DiagnosticReport | null>(null);

  const pick = (set: (f: File) => void) => (f: File) => {
    if (f.size > MAX_BYTES) return setErr(`${f.name} is larger than 2 MB.`);
    setErr(null); set(f);
  };
  const run = async () => {
    if (!ref || !prod) return;
    setBusy(true); setErr(null); setReport(null);
    try {
      const body: CsvRequest = {
        reference: await ref.text(), production: await prod.text(), model_name: form.model_name, model_version: form.model_version,
        min_precision: Number(form.min_precision), max_psi: Number(form.max_psi), max_null_rate: Number(form.max_null_rate),
      };
      setReport(await bridge.call<DiagnosticReport>('project.csvReport', body as unknown as Record<string, unknown>));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Analysis failed');
    }
    setBusy(false);
  };
  const field = (k: keyof typeof form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="ma-field"><span className="ma-label">{label}</span>
      <input className="ma-input" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} {...props} /></label>
  );
  return (
    <Drawer title="Upload CSV Check" subtitle="Run drift and cohort diagnostics on your own data" onClose={onClose}>
      <div className="ma-stack">
        <p className="ma-muted" style={{ margin: 0 }}>Each file needs <code className="ma-mono">y_true</code> and <code className="ma-mono">y_pred</code> columns (0/1); an optional <code className="ma-mono">y_score</code> enables calibration checks. All other shared columns are analysed as features. Files stay inside your Atlassian-hosted request and are not stored.</p>
        <div className="ma-form-grid">
          <FileDrop label="Reference CSV" file={ref} onFile={pick(setRef)} />
          <FileDrop label="Production CSV" file={prod} onFile={pick(setProd)} />
        </div>
        <div className="ma-form-grid">
          {field('model_name', 'Model name', { maxLength: 80 })}
          {field('model_version', 'Version', { maxLength: 20 })}
          {field('min_precision', 'Min precision', { inputMode: 'decimal' })}
          {field('max_psi', 'Max PSI', { inputMode: 'decimal' })}
          {field('max_null_rate', 'Max null rate', { inputMode: 'decimal' })}
        </div>
        <div className="ma-row">
          <button className="ma-btn ma-btn--primary" disabled={!ref || !prod || busy} onClick={run}>{busy && <span className="ma-spinner" />}Run analysis</button>
        </div>
        {err && <div className="ma-banner ma-banner--critical" role="alert"><div className="ma-row"><IconAlert />{err}</div></div>}
        {report && <><div className="ma-banner"><strong>{report.headline}</strong></div><Kpis report={report} /><EvidenceTabs report={report} audit={[]} /></>}
      </div>
    </Drawer>
  );
}

function SeedDialog({ busy, onConfirm, onCancel }: { busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="ma-overlay ma-overlay--center" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div className="ma-modal" role="dialog" aria-modal="true" aria-labelledby="seed-title">
        <div className="ma-modal__head"><h2 id="seed-title">Seed demo workspace?</h2></div>
        <div className="ma-modal__body">
          <p className="ma-muted" style={{ margin: 0 }}>This creates three Confluence Model Cards (FraudShield, ChurnGuard, CreditRank) and three Jira issues in this project, each linked to its card. Running it again reuses what already exists; nothing is duplicated.</p>
        </div>
        <div className="ma-modal__foot">
          <button className="ma-btn ma-btn--subtle" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="ma-btn ma-btn--primary" onClick={onConfirm} disabled={busy}>{busy && <span className="ma-spinner" />}Seed workspace</button>
        </div>
      </div>
    </div>
  );
}

export function ProjectControlRoom({ bridge }: { bridge: Bridge }) {
  const [ov, setOv] = useState<ProjectOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [inspect, setInspect] = useState<MonitoredModel | null>(null);
  const [csvOpen, setCsvOpen] = useState(false);
  const [seedOpen, setSeedOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [seed, setSeed] = useState<SeedResult | null>(null);

  useEffect(() => setPreviewMode(bridge.context.mode === 'preview'), [bridge]);

  const load = useCallback(async () => {
    try {
      setErr(null);
      setOv(await bridge.call<ProjectOverview>('project.overview'));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load models');
    }
  }, [bridge]);
  useEffect(() => { void load(); }, [load]);

  const doSeed = async () => {
    setSeeding(true);
    try {
      setSeed(await bridge.call<SeedResult>('project.seed'));
      setSeedOpen(false);
      await load();
    } catch (e) {
      setSeedOpen(false);
      setErr(e instanceof Error ? e.message : 'Seeding failed');
    }
    setSeeding(false);
  };

  const s = ov?.summary;
  return (
    <main className="ma-page">
      <header className="ma-pagehead">
        <div className="ma-grow">
          <h1>ModelAudit</h1>
          <div className="ma-muted">ML Drift &amp; Slice-Failure Diagnostics</div>
        </div>
        <div className="ma-row">
          <button className="ma-btn" onClick={() => setCsvOpen(true)}><IconUpload />Upload CSV Check</button>
          <button className="ma-btn ma-btn--primary" onClick={() => setSeedOpen(true)}><IconPlus />Seed Demo Workspace</button>
        </div>
      </header>

      {err && <div className="ma-banner ma-banner--critical" role="alert" style={{ marginBottom: 16 }}><div className="ma-row"><IconAlert />{err}</div></div>}

      {seed && (
        <section className="ma-banner ma-banner--success" style={{ marginBottom: 24 }} aria-label="Seed result">
          <div className="ma-row"><IconCheck /><strong>{seed.created ? 'Demo workspace ready' : 'Demo workspace already existed — nothing duplicated'}</strong>
            <button className="ma-btn ma-btn--subtle ma-btn--sm" style={{ marginLeft: 'auto' }} onClick={() => setSeed(null)}>Dismiss</button></div>
          <p className="ma-muted" style={{ margin: '4px 0 8px' }}>Open a ticket and <strong>assign it to ModelAudit</strong> to start the workflow.</p>
          <div className="ma-table-wrap"><table className="ma-table">
            <caption className="ma-sr">Seeded issues</caption>
            <thead><tr><th scope="col">Issue</th><th scope="col">Summary</th><th scope="col">Model Card</th></tr></thead>
            <tbody>{seed.issues.map((i) => (
              <tr key={i.key}><td><ExternalLink href={i.url}><strong>{i.key}</strong></ExternalLink></td><td>{i.summary}</td>
                <td><ExternalLink href={i.modelCardUrl}>Open Model Card</ExternalLink></td></tr>))}</tbody>
          </table></div>
          {seed.notes.map((n) => <p key={n} className="ma-caption">{n}</p>)}
        </section>
      )}

      <IntegrationsBar bridge={bridge} />

      <section className="ma-summary" aria-label="Fleet summary">
        {[
          ['Monitored models', s ? String(s.monitored) : '—'],
          ['Active SLA breaches', s ? String(s.activeBreaches) : '—'],
          ['Open drift tickets', s ? String(s.openDriftTickets) : '—'],
          ['Mean fleet health', s?.meanHealth != null ? `${s.meanHealth}/100` : '—'],
        ].map(([label, value]) => (
          <div className="ma-kpi" style={{ display: 'block' }} key={label}>
            <div className="ma-kpi__label">{label}</div>
            <div className="ma-kpi__value">{value}</div>
          </div>
        ))}
      </section>

      <section className="ma-card" aria-label="Monitored models">
        <div className="ma-card__head"><h2>Monitored models</h2><span className="ma-caption">Discovered from Confluence Model Cards</span></div>
        {!ov && !err && <div className="ma-card__body ma-muted" aria-busy="true">Loading models…</div>}
        {ov && ov.models.length === 0 && (
          <div className="ma-empty">
            <h3>No Model Cards found</h3>
            <p style={{ margin: '0 0 12px' }}>ModelAudit monitors models that have a Confluence page titled “Model Card: &lt;name&gt; &lt;version&gt;”.</p>
            <button className="ma-btn ma-btn--primary" onClick={() => setSeedOpen(true)}><IconPlus />Seed Demo Workspace</button>
          </div>
        )}
        {ov && ov.models.length > 0 && (
          <div className="ma-table-wrap"><table className="ma-table">
            <caption className="ma-sr">Monitored models</caption>
            <thead><tr>
              <th scope="col">Model</th><th scope="col">Health</th><th scope="col">Status</th>
              <th scope="col">Last check</th><th scope="col">Open linked issues</th><th scope="col"><span className="ma-sr">Actions</span></th>
            </tr></thead>
            <tbody>{ov.models.map((m) => (
              <tr key={m.pageId}>
                <td><div style={{ fontWeight: 600 }}>{m.modelName} <span className="ma-pill">{m.modelVersion}</span></div>
                  <div className="ma-caption"><ExternalLink href={m.url}>Model Card</ExternalLink>{m.sla.owner ? ` · ${m.sla.owner}` : ''}</div></td>
                <td>{m.healthScore === null ? <span className="ma-muted">—</span> : (
                  <span className="ma-row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                    <span className="ma-minibar" role="img" aria-label={`Health ${m.healthScore} of 100`}><span style={{ width: `${m.healthScore}%`, background: healthColor(m.healthScore) }} /></span>
                    <span className="num" style={{ fontWeight: 600 }}>{m.healthScore}</span></span>)}</td>
                <td><StatusLozenge tone={severityTone(m.severity)}>{severityLabel(m.severity)}</StatusLozenge></td>
                <td className="num ma-muted">{utcStamp(m.lastCheck)}</td>
                <td>{m.openIssues.length === 0 ? <span className="ma-muted">None</span> : m.openIssues.map((i) => (
                  <div key={i.key}><ExternalLink href={i.url}>{i.key}</ExternalLink> <span className="ma-caption">{i.summary.length > 56 ? `${i.summary.slice(0, 56)}…` : i.summary}</span></div>))}</td>
                <td><button className="ma-btn ma-btn--sm" onClick={() => setInspect(m)}>Inspect</button></td>
              </tr>))}</tbody>
          </table></div>
        )}
      </section>

      {seedOpen && <SeedDialog busy={seeding} onConfirm={doSeed} onCancel={() => setSeedOpen(false)} />}
      {csvOpen && <CsvDrawer bridge={bridge} onClose={() => setCsvOpen(false)} />}
      {inspect && <ModelDrawer bridge={bridge} model={inspect} onClose={() => setInspect(null)} />}
    </main>
  );
}
