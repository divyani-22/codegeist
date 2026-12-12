import { useCallback, useEffect, useRef, useState } from 'react';
import type { IssueState, RemediationId } from '../../../../src/types/diagnostics';
import type { Bridge } from '../api/forgeBridge';
import { BlastRadius } from '../components/BlastRadius';
import { AuditTimeline } from '../components/AuditTimeline';
import { EvidenceTabs } from '../components/EvidenceTabs';
import { ExternalLink } from '../components/ExternalLink';
import { IconAlert, IconCheck, IconRefresh } from '../components/Icons';
import { Kpis } from '../components/Kpis';
import { PrecedentCard } from '../components/PrecedentCard';
import { RemediationBanner } from '../components/RemediationBanner';
import { StatusLozenge } from '../components/StatusLozenge';
import { stateBadge } from '../components/format';

export function IssuePanelView({ bridge }: { bridge: Bridge }) {
  const [st, setSt] = useState<IssueState | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) { setSlow(false); return; }
    const t = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(t);
  }, [busy]);
  const alive = useRef(true);

  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    try {
      setErr(null);
      return await fn();
    } catch (e) {
      if (alive.current) setErr(e instanceof Error ? e.message : 'Something went wrong');
      return undefined;
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    run(() => bridge.call<IssueState>('panel.getState')).then((s) => s && alive.current && setSt(s));
    return () => { alive.current = false; };
  }, [bridge, run]);

  // Poll while the agent is working, so the panel reflects progress made via Rovo chat or comments too.
  useEffect(() => {
    if (st?.state !== 'working') return;
    const t = setInterval(() => {
      bridge.call<IssueState>('panel.getState').then((s) => alive.current && setSt(s)).catch(() => undefined);
    }, 2000);
    return () => clearInterval(t);
  }, [st?.state, bridge]);

  const diagnose = async () => {
    setBusy(true);
    const s = await run(() => bridge.call<IssueState>('panel.diagnose'));
    if (s) setSt(s);
    setBusy(false);
  };
  const approve = async (id: RemediationId) => {
    setBusy(true);
    const s = await run(() => bridge.call<IssueState>('panel.decide', { decision: id }));
    if (s) setSt(s);
    setBusy(false);
  };

  if (!st && !err) return <div className="ma-section ma-muted" aria-busy="true">Loading ModelAudit…</div>;

  const state = st?.state ?? 'none';
  const badge = stateBadge(state);
  const report = st?.report ?? null;
  const working = state === 'working';

  return (
    <div className="ma-section ma-stack" style={{ gap: 14 }}>
      <header className="ma-row" style={{ gap: 10 }}>
        <div className="ma-grow">
          <div className="ma-row" style={{ gap: 8 }}>
            <h2>{report ? report.model_name : 'ModelAudit'}</h2>
            {report && <span className="ma-pill">{report.model_version}</span>}
            <StatusLozenge tone={badge.tone}>{badge.label}</StatusLozenge>
          </div>
          <div className="ma-caption" style={{ marginTop: 2 }}>
            {st?.modelCard?.url
              ? <>Model Card: <ExternalLink href={st.modelCard.url}>{(st.modelCard.title ?? 'Model Card').replace(/^Model Card:\s*/i, '')}</ExternalLink></>
              : 'Assign this issue to ModelAudit, or run diagnostics here'}
          </div>
        </div>
        <button className="ma-btn ma-btn--subtle" onClick={diagnose} disabled={busy || working}>
          {busy || working ? <span className="ma-spinner" /> : <IconRefresh />}
          {report ? 'Refresh diagnostics' : 'Run diagnostics'}
        </button>
      </header>

      {err && <div className="ma-banner ma-banner--critical" role="alert"><div className="ma-row"><IconAlert /><span>{err}</span></div></div>}

      {state === 'none' && !err && (
        <div className="ma-card"><div className="ma-empty">
          <h3>No diagnostics yet</h3>
          <p style={{ margin: '0 0 12px' }}>ModelAudit compares production against the reference data and the thresholds on the linked Confluence Model Card, then asks you how to proceed.</p>
          <button className="ma-btn ma-btn--primary" onClick={diagnose} disabled={busy}>{busy && <span className="ma-spinner" />}Run diagnostics</button>
        </div></div>
      )}

      {working && !report && (
        <div className="ma-banner ma-banner--info" role="status">
          <div className="ma-row"><span className="ma-spinner" /><strong>Analysing production data</strong></div>
          <p className="ma-muted" style={{ margin: '4px 0 8px' }}>{st?.message || 'Reading the Model Card, testing feature drift and mining failing cohorts…'}</p>
          <AuditTimeline entries={st?.audit ?? []} />
        </div>
      )}

      {state === 'failed' && (
        <div className="ma-banner ma-banner--critical" role="alert"><div className="ma-row"><IconAlert /><strong>Diagnostics failed</strong></div><p style={{ margin: '4px 0 0' }}>{st?.message}</p></div>
      )}

      {report && <Kpis report={report} />}

      {busy && slow && <p className="ma-muted" role="status">Still working — the analysis service may be waking up (first call can take up to a minute).</p>}
      {state === 'input-required' && report && <RemediationBanner options={report.options} busy={busy} onApprove={approve} />}

      {working && report && (
        <div className="ma-banner ma-banner--info" role="status"><div className="ma-row"><span className="ma-spinner" />Applying your decision…</div></div>
      )}

      {state === 'completed' && st && (
        <div className="ma-banner ma-banner--success">
          <div className="ma-row"><IconCheck /><strong>Remediation recorded</strong></div>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {st.actions.map((a, i) => (
              <li key={i} className={a.ok ? '' : 'ma-muted'}>{a.ok ? 'Done' : a.skipped ? 'Not applied' : 'Failed'}: {a.action}{a.detail ? <span className="ma-caption"> — {a.detail}</span> : null}</li>
            ))}
          </ul>
        </div>
      )}

      <details className="ma-card" style={{ padding: '8px 16px' }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Other ways to run ModelAudit</summary>
        <ul className="ma-muted" style={{ margin: '8px 0 4px', paddingLeft: 18 }}>
          <li>This panel works on its own: run diagnostics above and approve Option A, B or C when asked. No Rovo setup is needed.</li>
          <li>In Jira, assign this issue to <strong>@ModelAudit</strong> and reply “Proceed with Option B” in the conversation (needs Rovo).</li>
          <li>In Rovo Studio or an IDE, connect the <strong>ModelAudit MCP</strong> server to call the diagnostics, SLA and ledger tools.</li>
        </ul>
      </details>

      {report && <PrecedentCard precedent={st?.precedent} />}

      {report && <BlastRadius bridge={bridge} owner={report.sla.owner} />}

      {report && <EvidenceTabs report={report} audit={st?.audit ?? []} bridge={bridge} />}
    </div>
  );
}
