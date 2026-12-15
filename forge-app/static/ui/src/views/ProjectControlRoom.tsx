import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { CsvRequest, DiagnosticReport, FixComparison, MonitoredModel, OpenIncidentResult, ProjectOverview, SeedResult } from '../../../../src/types/diagnostics';
import type { Bridge } from '../api/forgeBridge';
import { FixResult } from '../components/FixResult';
import { IntegrationsBar } from '../components/IntegrationsBar';
import { SelfTestCard } from '../components/SelfTestCard';
import { EvidenceTabs } from '../components/EvidenceTabs';
import { ModelSpotlight, pickSpotlight } from '../components/ModelSpotlight';
import { ExternalLink, setPreviewMode } from '../components/ExternalLink';
import { IconAlert, IconCheck, IconFile, IconLink, IconPlus, IconPulse, IconUpload } from '../components/Icons';
import { Drawer, Modal } from '../components/Overlay';
import { StatusLozenge } from '../components/StatusLozenge';
import { Verdict, VerdictSkeleton } from '../components/Verdict';
import { healthColor, severityLabel, severityTone, utcStamp } from '../components/format';

const MAX_BYTES = 2 * 1024 * 1024;
// Real public data (ULB credit-card fraud, day 1 vs day 2), shipped with the UI. See datasets/real/ulb_creditcard/README.md.
const SAMPLE = { reference: './samples/ulb-reference.csv', production: './samples/ulb-production.csv' };

function ModelDrawer({ bridge, model, onClose }: { bridge: Bridge; model: MonitoredModel | null; onClose: () => void }) {
  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const shown = useRef<MonitoredModel | null>(null);
  if (model) shown.current = model; // keep content while the drawer animates out
  const m = shown.current;
  useEffect(() => {
    setReport(null); setErr(null);
    if (!model?.scenarioId) return;
    let live = true;
    bridge.call<DiagnosticReport>('project.scenarioReport', { id: model.scenarioId }).then((r) => live && setReport(r)).catch((e: Error) => live && setErr(e.message));
    return () => { live = false; };
  }, [bridge, model]);
  return (
    <Drawer open={!!model} title={m ? `${m.modelName} ${m.modelVersion}` : ''} subtitle="Latest check against its Model Card" onClose={onClose}>
      {m && !m.scenarioId && <div className="ma-banner ma-banner--info">No reference and production data is connected to this model yet. Use <strong>Upload CSV check</strong> to analyse an export.</div>}
      {err && <div className="ma-banner ma-banner--critical" role="alert">{err}</div>}
      {m?.scenarioId && !report && !err && <VerdictSkeleton />}
      {report && <div className="ma-stack"><Verdict key={report.report_id} report={report} /><EvidenceTabs report={report} audit={[]} /></div>}
      {m && <p className="ma-caption" style={{ marginTop: 'var(--ds-space-200)' }}>Model Card: <ExternalLink href={m.url}>{m.title}</ExternalLink></p>}
    </Drawer>
  );
}

function FileDrop({ label, file, onFile }: { label: string; file: File | null; onFile: (f: File) => void }) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  return (
    <div className="ma-field">
      <span className="ma-label" id={id}>{label}</span>
      <div className={`ma-drop ${over ? 'is-over' : ''} ${file ? 'is-set' : ''}`} role="button" tabIndex={0} aria-labelledby={id} aria-describedby={`${id}-v`}
        onClick={() => input.current?.click()} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
        <span id={`${id}-v`}>{file ? <><IconFile /> {file.name} <span className="ma-caption">({(file.size / 1024).toFixed(0)} KB)</span></>
          : <><IconUpload /> Drop a CSV or click to browse</>}</span>
        <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
      </div>
    </div>
  );
}

function CsvDrawer({ bridge, open, onClose }: { bridge: Bridge; open: boolean; onClose: () => void }) {
  const [ref, setRef] = useState<File | null>(null);
  const [prod, setProd] = useState<File | null>(null);
  const [form, setForm] = useState({ model_name: 'Uploaded model', model_version: 'custom', min_precision: '0.90', max_psi: '0.20', max_null_rate: '0.02' });
  const [busy, setBusy] = useState<false | 'sample' | 'run'>(false);
  const [err, setErr] = useState<string | null>(null);
  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [sample, setSample] = useState(false);
  const [after, setAfter] = useState<File | null>(null);
  const [fix, setFix] = useState<FixComparison | null>(null);

  const pick = (set: (f: File) => void) => (f: File) => {
    if (f.size > MAX_BYTES) return setErr(`${f.name} is larger than 2 MB. Sample it down or keep fewer columns, then try again.`);
    setErr(null); setSample(false); set(f);
  };
  const loadSample = async () => {
    setBusy('sample'); setErr(null);
    try {
      const [a, b] = await Promise.all([SAMPLE.reference, SAMPLE.production].map(async (u) => {
        const r = await fetch(u);
        if (!r.ok) throw new Error(`could not load ${u} (${r.status})`);
        return new File([await r.blob()], u.split('/').pop()!, { type: 'text/csv' });
      }));
      setRef(a); setProd(b); setSample(true);
      setForm({ model_name: 'CardGuard', model_version: 'day-2', min_precision: '0.95', max_psi: '0.20', max_null_rate: '0.02' });
    } catch (e) {
      setErr(`The sample data could not be loaded: ${e instanceof Error ? e.message : 'unknown error'}. Download it from datasets/real/ulb_creditcard in the repository instead.`);
    }
    setBusy(false);
  };
  const run = async () => {
    if (!ref || !prod) return;
    setBusy('run'); setErr(null); setReport(null);
    try {
      const body: CsvRequest = {
        reference: await ref.text(), production: await prod.text(), model_name: form.model_name, model_version: form.model_version,
        min_precision: Number(form.min_precision), max_psi: Number(form.max_psi), max_null_rate: Number(form.max_null_rate),
      };
      setReport(await bridge.call<DiagnosticReport>('project.csvReport', body as unknown as Record<string, unknown>));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'The analysis failed.');
    }
    setBusy(false);
  };
  const verifyFix = async () => {
    if (!ref || !prod || !after) return;
    setBusy('run'); setErr(null); setFix(null);
    try {
      setFix(await bridge.call<FixComparison>('project.verifyFix', {
        reference: await ref.text(), production_before: await prod.text(), production_after: await after.text(),
        model_name: form.model_name, model_version: form.model_version,
        min_precision: Number(form.min_precision), max_psi: Number(form.max_psi), max_null_rate: Number(form.max_null_rate),
      }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'The comparison failed.');
    }
    setBusy(false);
  };
  const field = (k: keyof typeof form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => {
    const bad = k !== 'model_name' && k !== 'model_version' && (form[k] === '' || Number.isNaN(Number(form[k])));
    return (
      <label className="ma-field"><span className="ma-label">{label}</span>
        <input className="ma-input" value={form[k]} aria-invalid={bad || undefined} onChange={(e) => setForm({ ...form, [k]: e.target.value })} {...props} /></label>
    );
  };
  return (
    <Drawer open={open} title="Upload CSV check" subtitle="Run the same drift and cohort engine on your own data" onClose={onClose}>
      <div className="ma-stack">
        <div className="ma-sample">
          <div className="ma-grow" style={{ minWidth: 220 }}>
            <strong>No export handy? Try real public data</strong>
            <div className="ma-caption">ULB credit-card fraud transactions, day 1 as reference and day 2 as production. Nothing injected; negatives are down-sampled to fit 2 MB.</div>
          </div>
          <button className="ma-btn" onClick={loadSample} disabled={!!busy}>{busy === 'sample' && <span className="ma-spinner" />}{sample ? 'Sample loaded' : 'Load sample data'}</button>
        </div>
        <p className="ma-muted" style={{ margin: 0 }}>Each file needs <code>y_true</code> and <code>y_pred</code> columns (0 or 1). An optional <code>y_score</code> adds a calibration check. Every other shared column is analysed as a feature. Files are sent for this analysis only and are not stored.</p>
        <div className="ma-form-grid">
          <FileDrop label="Reference CSV (known good)" file={ref} onFile={pick(setRef)} />
          <FileDrop label="Production CSV (to check)" file={prod} onFile={pick(setProd)} />
        </div>
        <div className="ma-form-grid">
          {field('model_name', 'Model name', { maxLength: 80 })}
          {field('model_version', 'Version', { maxLength: 20 })}
          {field('min_precision', 'Minimum precision', { inputMode: 'decimal' })}
          {field('max_psi', 'Maximum PSI', { inputMode: 'decimal' })}
          {field('max_null_rate', 'Maximum null rate', { inputMode: 'decimal' })}
        </div>
        <details className="ma-details">
          <summary>Check a fix: compare with production data after the change</summary>
          <div className="ma-stack" style={{ gap: 8, padding: '0 var(--ds-space-200) var(--ds-space-200)' }}>
            <p className="ma-muted" style={{ margin: 0 }}>Uses the reference and thresholds above. A fix is called verified only if the SLA is cleared on the same baseline.</p>
            <FileDrop label="Production CSV after the fix" file={after} onFile={pick(setAfter)} />
            <div className="ma-row">
              <button className="ma-btn" disabled={!ref || !prod || !after || !!busy} onClick={verifyFix}>{busy === 'run' && <span className="ma-spinner" />}Verify the fix</button>
            </div>
            {fix && <FixResult result={fix} />}
          </div>
        </details>
        <div className="ma-row">
          <button className="ma-btn ma-btn--primary" disabled={!ref || !prod || !!busy} onClick={run}>{busy === 'run' && <span className="ma-spinner" />}Run analysis</button>
          {(!ref || !prod) && <span className="ma-caption">Add both files to run.</span>}
        </div>
        {err && <div className="ma-banner ma-banner--critical" role="alert"><div className="ma-row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}><IconAlert /><span>{err}</span></div></div>}
        {busy === 'run' && <VerdictSkeleton />}
        {report && <div className="ma-stack"><Verdict key={report.report_id} report={report} /><EvidenceTabs report={report} audit={[]} /></div>}
      </div>
    </Drawer>
  );
}

function FirstRun({ seeded, onSeed }: { seeded: boolean; onSeed: () => void }) {
  return (
    <section className="ma-card" aria-labelledby="fr-h">
      <div className="ma-card__head"><h2 id="fr-h">Get started in three steps</h2></div>
      <div className="ma-card__body">
        <ol className="ma-checklist">
          <li data-done={seeded}><span className="ma-checklist__n">{seeded ? <IconCheck /> : 1}</span><strong>Seed the demo workspace</strong>
            <span className="ma-caption">Creates three Model Cards in Confluence and three linked Jira issues.{!seeded && <> <button className="ma-linkbtn" onClick={onSeed}>Seed now</button></>}</span></li>
          <li><span className="ma-checklist__n">2</span><strong>Assign an issue to ModelAudit</strong>
            <span className="ma-caption">Or open the issue and press Run diagnostics in the ModelAudit panel.</span></li>
          <li><span className="ma-checklist__n">3</span><strong>Approve a fix</strong>
            <span className="ma-caption">Subtasks, a label and a Model Card changelog row appear after you approve.</span></li>
        </ol>
      </div>
    </section>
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
  const [opening, setOpening] = useState<string | null>(null);
  const [opened, setOpened] = useState<{ model: string; res: OpenIncidentResult } | null>(null);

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
  const openIncident = async (m: MonitoredModel) => {
    setOpening(m.pageId);
    try {
      const res = await bridge.call<OpenIncidentResult>('project.openIncident', { pageId: m.pageId });
      setOpened({ model: m.modelName, res });
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not open the incident');
    }
    setOpening(null);
  };
  const closeCsv = useCallback(() => setCsvOpen(false), []);
  const closeInspect = useCallback(() => setInspect(null), []);
  const closeSeed = useCallback(() => !seeding && setSeedOpen(false), [seeding]);

  const s = ov?.summary;
  const empty = ov && ov.models.length === 0;
  return (
    <main className="ma-page">
      <header className="ma-pagehead">
        <div className="ma-grow">
          <h1>ModelAudit</h1>
          <p>Drift and failing-cohort forensics for every model with a Confluence Model Card. A human approves every fix.</p>
        </div>
        <div className="ma-row">
          <button className="ma-btn" onClick={() => setCsvOpen(true)}><IconUpload />Upload CSV check</button>
          <button className={`ma-btn ${empty ? 'ma-btn--primary' : ''}`} onClick={() => setSeedOpen(true)}><IconPlus />Seed demo workspace</button>
        </div>
      </header>

      {err && (
        <div className="ma-banner ma-banner--critical" role="alert">
          <div className="ma-row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}><IconAlert /><div className="ma-grow"><strong>Something went wrong</strong><p className="ma-muted">{err}</p></div>
            <button className="ma-btn ma-btn--sm" onClick={() => void load()}>Try again</button></div>
        </div>
      )}

      {seed && (
        <section className="ma-banner ma-banner--success" aria-label="Seed result" role="status">
          <div className="ma-row"><IconCheck /><strong>{seed.created ? 'Demo workspace ready' : 'Demo workspace already existed. Nothing was duplicated.'}</strong>
            <button className="ma-btn ma-btn--subtle ma-btn--sm" style={{ marginLeft: 'auto' }} onClick={() => setSeed(null)}>Dismiss</button></div>
          <p className="ma-muted">Open an issue and <strong>assign it to ModelAudit</strong> to start the workflow.</p>
          <div className="ma-table-wrap" style={{ marginTop: 'var(--ds-space-100)' }}><table className="ma-table">
            <caption className="ma-sr">Seeded issues</caption>
            <thead><tr><th scope="col">Issue</th><th scope="col">Summary</th><th scope="col">Model Card</th></tr></thead>
            <tbody>{seed.issues.map((i) => (
              <tr key={i.key}><td><ExternalLink href={i.url}><strong>{i.key}</strong></ExternalLink></td><td>{i.summary}</td>
                <td><ExternalLink href={i.modelCardUrl}>Open Model Card</ExternalLink></td></tr>))}</tbody>
          </table></div>
          {seed.notes.map((n) => <p key={n} className="ma-caption">{n}</p>)}
        </section>
      )}

      {(empty || (ov && !ov.seeded && ov.models.length < 2)) && <FirstRun seeded={!!ov?.seeded || !!seed} onSeed={() => setSeedOpen(true)} />}

      {opened && (
        <section className="ma-banner ma-banner--success" role="status" aria-label="Incident opened">
          <div className="ma-row"><IconCheck /><strong>{opened.res.created ? `Incident opened for ${opened.model}` : `An open issue already covers ${opened.model}`}</strong>
            <button className="ma-btn ma-btn--subtle ma-btn--sm" style={{ marginLeft: 'auto' }} onClick={() => setOpened(null)}>Dismiss</button></div>
          <p className="ma-muted"><ExternalLink href={opened.res.url}><strong>{opened.res.key}</strong></ExternalLink>. Assign it to <strong>ModelAudit</strong> to find the failing cohort. Nothing else was changed.</p>
        </section>
      )}

      {s && (s.unwatchedBreaches ?? 0) > 0 && (
        <div className="ma-banner ma-banner--warning" role="status">
          <div className="ma-row"><IconAlert /><strong>{s.unwatchedBreaches} model{s.unwatchedBreaches === 1 ? '' : 's'} breaching the Model Card SLA with no open incident</strong></div>
          <p className="ma-muted">Nobody is looking at {s.unwatchedBreaches === 1 ? 'it' : 'them'} in Jira yet. Use <strong>Open incident</strong> in the table; a person decides, nothing is opened automatically.</p>
        </div>
      )}

      {!empty && <ul className="ma-kpis" aria-label="Fleet summary">
        <li className="ma-kpi ma-kpi--blue"><span className="ma-kpi__icon" aria-hidden="true"><IconFile /></span>
          <span className="ma-kpi__label">Monitored models</span><strong className="ma-kpi__value">{s ? s.monitored : <span className="ma-skel" style={{ width: 32, height: 28, display: 'inline-block' }} />}</strong>
          <span className="ma-kpi__sub">Each has a Confluence Model Card</span></li>
        <li className={`ma-kpi ${s && s.activeBreaches > 0 ? 'ma-kpi--red' : 'ma-kpi--green'}`}><span className="ma-kpi__icon" aria-hidden="true">{s && s.activeBreaches > 0 ? <IconAlert /> : <IconCheck />}</span>
          <span className="ma-kpi__label">Active SLA breaches</span><strong className="ma-kpi__value">{s ? s.activeBreaches : '—'}</strong>
          <span className="ma-kpi__sub">{s ? (s.activeBreaches > 0 ? 'Against Model Card limits' : 'Everything within limits') : ' '}</span></li>
        <li className="ma-kpi ma-kpi--purple"><span className="ma-kpi__icon" aria-hidden="true"><IconLink /></span>
          <span className="ma-kpi__label">Open drift tickets</span><strong className="ma-kpi__value">{s ? s.openDriftTickets : '—'}</strong>
          <span className="ma-kpi__sub">Jira issues that mention a model</span></li>
        <li className="ma-kpi ma-kpi--orange"><span className="ma-kpi__icon" aria-hidden="true"><IconPulse /></span>
          <span className="ma-kpi__label">Mean fleet health</span><strong className="ma-kpi__value">{s?.meanHealth != null ? <>{s.meanHealth}<small>/100</small></> : '—'}</strong>
          <span className="ma-kpi__sub">Average of the checked models</span></li>
      </ul>}

      <div className="ma-dash">
      <section className="ma-card" aria-labelledby="mm-h">
        <div className="ma-card__head"><h2 id="mm-h">Monitored models</h2><span className="ma-caption">Discovered from Confluence pages titled “Model Card: name version”</span></div>
        {!ov && !err && (
          <div className="ma-card__body ma-stack" style={{ gap: 'var(--ds-space-150)' }} aria-busy="true" aria-label="Loading models">
            {[0, 1, 2].map((i) => <span key={i} className="ma-skel" style={{ height: 36 }} />)}
          </div>
        )}
        {empty && (
          <div className="ma-empty">
            <span className="ma-empty__art"><IconPulse /></span>
            <h3>No Model Cards found yet</h3>
            <p>ModelAudit monitors every model that has a Confluence page titled “Model Card: &lt;name&gt; &lt;version&gt;”. Seed the demo workspace to create three.</p>
          </div>
        )}
        {ov && ov.models.length > 0 && (
          <div className="ma-table-wrap"><table className="ma-table">
            <caption className="ma-sr">Monitored models</caption>
            <thead><tr>
              <th scope="col">Model</th><th scope="col">Health</th><th scope="col">Status</th>
              <th scope="col">Last check</th><th scope="col">Open issues</th><th scope="col"><span className="ma-sr">Actions</span></th>
            </tr></thead>
            <tbody>{ov.models.map((m) => (
              <tr key={m.pageId}>
                <td><div className="ma-row" style={{ gap: 'var(--ds-space-075)', flexWrap: 'nowrap' }}><strong>{m.modelName}</strong><span className="ma-pill">{m.modelVersion}</span></div>
                  <div className="ma-caption"><ExternalLink href={m.url}>Model Card</ExternalLink>{m.sla.owner ? ` · ${m.sla.owner}` : ''}</div></td>
                <td>{m.healthScore === null ? <span className="ma-muted">Not checked</span> : (
                  <span className="ma-row" style={{ gap: 'var(--ds-space-100)', flexWrap: 'nowrap' }}>
                    <span className="ma-minibar" role="img" aria-label={`Health ${m.healthScore} of 100`}><span style={{ width: `${m.healthScore}%`, background: healthColor(m.healthScore) }} /></span>
                    <span className="num" style={{ fontWeight: 600 }}>{m.healthScore}</span></span>)}</td>
                <td><StatusLozenge tone={severityTone(m.severity)}>{severityLabel(m.severity)}</StatusLozenge></td>
                <td className="num ma-muted" style={{ whiteSpace: 'nowrap' }}>{utcStamp(m.lastCheck)}</td>
                <td style={{ minWidth: 180 }}>{m.openIssues.length === 0 ? (m.unwatched ? (
                  <div className="ma-stack" style={{ gap: 'var(--ds-space-050)' }}>
                    <StatusLozenge tone="warning">No open incident</StatusLozenge>
                    <button className="ma-btn ma-btn--sm" onClick={() => void openIncident(m)} disabled={opening !== null} aria-label={`Open incident for ${m.modelName}`}>
                      {opening === m.pageId && <span className="ma-spinner" />}Open incident</button>
                  </div>) : <span className="ma-muted">None</span>) : m.openIssues.map((i) => (
                  <div key={i.key} className="ma-truncate" style={{ maxWidth: 320 }}><ExternalLink href={i.url}>{i.key}</ExternalLink> <span className="ma-caption">{i.summary}</span></div>))}</td>
                <td style={{ textAlign: 'right' }}><button className="ma-btn ma-btn--sm" onClick={() => setInspect(m)} aria-label={`Inspect ${m.modelName}`}>Inspect</button></td>
              </tr>))}</tbody>
          </table></div>
        )}
      </section>
      {ov && (() => {
        const sp = pickSpotlight(ov.models);
        return sp ? <ModelSpotlight model={sp} opening={opening === sp.pageId} onInspect={() => setInspect(sp)} onOpenIncident={() => void openIncident(sp)} /> : null;
      })()}
      </div>

      <SelfTestCard bridge={bridge} />

      <IntegrationsBar bridge={bridge} />

      <Modal open={seedOpen} title="Seed the demo workspace?" onClose={closeSeed} dismissable={!seeding}
        footer={<>
          <button className="ma-btn ma-btn--subtle" onClick={closeSeed} disabled={seeding}>Cancel</button>
          <button className="ma-btn ma-btn--primary" onClick={doSeed} disabled={seeding}>{seeding && <span className="ma-spinner" />}Seed workspace</button>
        </>}>
        <p className="ma-muted" style={{ margin: 0 }}>This creates three Confluence Model Cards (FraudShield, ChurnGuard and CreditRank, with synthetic data) and three Jira issues in this project, each linked to its card. Running it again reuses what exists; nothing is duplicated.</p>
      </Modal>
      <CsvDrawer bridge={bridge} open={csvOpen} onClose={closeCsv} />
      <ModelDrawer bridge={bridge} model={inspect} onClose={closeInspect} />
    </main>
  );
}
