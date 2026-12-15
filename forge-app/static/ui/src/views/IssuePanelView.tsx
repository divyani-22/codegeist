import { useCallback, useEffect, useRef, useState } from 'react';
import type { IssueState, RemediationId } from '../../../../src/types/diagnostics';
import type { Bridge } from '../api/forgeBridge';
import { BlastRadius } from '../components/BlastRadius';
import { AuditTimeline } from '../components/AuditTimeline';
import { EvidenceTabs } from '../components/EvidenceTabs';
import { ExternalLink } from '../components/ExternalLink';
import { IconAlert, IconCheck, IconChevron, IconPulse, IconRefresh } from '../components/Icons';
import { LifecycleStepper } from '../components/LifecycleStepper';
import { PrecedentCard } from '../components/PrecedentCard';
import { RemediationBanner } from '../components/RemediationBanner';
import { StatusLozenge } from '../components/StatusLozenge';
import { Verdict, VerdictSkeleton } from '../components/Verdict';
import { stateBadge } from '../components/format';
import { shouldRefresh } from '../api/liveRefresh';

const LIVE_CHANNEL = 'modelaudit-issue-state'; // keep equal to CHANNEL in src/realtime/notify.ts

const SLOW_MS = 8000; // past this, say why: the free backend may be waking up

export function IssuePanelView({ bridge }: { bridge: Bridge }) {
  const [st, setSt] = useState<IssueState | null>(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const alive = useRef(true);

  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setErr(null);
    const t = window.setTimeout(() => alive.current && setSlow(true), SLOW_MS);
    try {
      return await fn();
    } catch (e) {
      if (alive.current) setErr(e instanceof Error ? e.message : 'Something went wrong');
      return undefined;
    } finally {
      window.clearTimeout(t);
      if (alive.current) setSlow(false);
    }
  }, []);

  const load = useCallback(() => run(() => bridge.call<IssueState>('panel.getState')).then((s) => s && alive.current && setSt(s)), [bridge, run]);
  useEffect(() => {
    alive.current = true;
    void load();
    return () => { alive.current = false; };
  }, [load]);

  // Poll while the agent works, so progress made from Rovo chat or a Jira comment shows up here too.
  useEffect(() => {
    if (st?.state !== 'working') return;
    const t = setInterval(() => {
      bridge.call<IssueState>('panel.getState').then((s) => alive.current && setSt(s)).catch(() => undefined);
    }, 2000);
    return () => clearInterval(t);
  }, [st?.state, bridge]);

  // Live refresh: another tab or person diagnosed or approved on this issue, so reload. Skipped while our own action runs.
  const busyRef = useRef(false);
  busyRef.current = busy;
  useEffect(() => {
    let off: (() => void) | undefined;
    let cancelled = false;
    void bridge.subscribe(LIVE_CHANNEL, (payload) => {
      if (shouldRefresh(payload, busyRef.current)) bridge.call<IssueState>('panel.getState').then((s) => alive.current && setSt(s)).catch(() => undefined);
    }).then((unsub) => { if (cancelled) unsub(); else off = unsub; });
    return () => { cancelled = true; off?.(); };
  }, [bridge]);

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

  const state = st?.state ?? 'none';
  const badge = stateBadge(state);
  const report = st?.report ?? null;
  const working = state === 'working' || (busy && !report);
  const firstLoad = !st && !err;
  const chosenIdx = report && st?.decision ? report.options.findIndex((o) => o.id === st.decision) : -1;
  const chosenLabel = chosenIdx >= 0 ? `Option ${'ABC'[chosenIdx] ?? ''}` : null;

  return (
    <div className="ma-section ma-stack" style={{ gap: 'var(--ds-space-200)' }} aria-busy={firstLoad || working}>
      <header className="ma-row" style={{ gap: 'var(--ds-space-150)', alignItems: 'flex-start', flexWrap: 'nowrap' }}>
        <div className="ma-grow">
          <div className="ma-row" style={{ gap: 'var(--ds-space-100)' }}>
            <h2 className="ma-truncate">{report ? report.model_name : 'ModelAudit'}</h2>
            {report && <span className="ma-pill">{report.model_version}</span>}
            {st && <StatusLozenge tone={badge.tone}>{badge.label}</StatusLozenge>}
          </div>
          <div className="ma-caption" style={{ marginTop: 'var(--ds-space-025)' }}>
            {st?.modelCard?.url
              ? <>Model Card: <ExternalLink href={st.modelCard.url}>{(st.modelCard.title ?? '').replace(/^Model Card:\s*/i, '') || 'Open page'}</ExternalLink></>
              : 'ML incident forensics for this issue'}
          </div>
        </div>
        {(report || state === 'failed') && (
          <button className="ma-btn ma-btn--subtle" onClick={diagnose} disabled={busy || working} title="Run the analysis again on the latest data">
            {busy || working ? <span className="ma-spinner" /> : <IconRefresh />}Re-run
          </button>
        )}
      </header>

      {(st || !err) && !firstLoad && <LifecycleStepper state={state} chosen={chosenLabel} />}

      {err && (
        <div className="ma-banner ma-banner--critical" role="alert">
          <div className="ma-row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}><IconAlert />
            <div className="ma-grow"><strong>ModelAudit could not reach its analysis service</strong><p className="ma-muted">{err}</p></div>
            <button className="ma-btn ma-btn--sm" onClick={() => void (st ? diagnose() : load())}>Try again</button>
          </div>
        </div>
      )}

      {slow && (
        <div className="ma-banner ma-banner--info" role="status">
          <strong>Waking up the analysis service</strong>
          <p className="ma-muted">The first request after a quiet period can take about a minute. You can leave this panel; the result is saved on the issue.</p>
        </div>
      )}

      {firstLoad && <VerdictSkeleton />}

      {state === 'none' && !err && !busy && (
        <div className="ma-card">
          <div className="ma-empty">
            <span className="ma-empty__art"><IconPulse /></span>
            <h3>Find out why this model degraded</h3>
            <p>ModelAudit reads the linked Confluence Model Card, compares production with the reference data, finds the failing cohort and asks you how to fix it. Nothing changes until you approve.</p>
            <div className="ma-row" style={{ justifyContent: 'center', marginTop: 'var(--ds-space-100)' }}>
              <button className="ma-btn ma-btn--primary" onClick={diagnose}>Run diagnostics</button>
            </div>
            <p className="ma-caption">Or assign this issue to <strong>ModelAudit</strong> in Jira.</p>
          </div>
        </div>
      )}

      {working && !report && (
        <div className="ma-stack" style={{ gap: 'var(--ds-space-150)' }} role="status" aria-live="polite">
          <VerdictSkeleton />
          <div className="ma-row ma-muted"><span className="ma-spinner" />{st?.message || 'Reading the Model Card, testing feature drift and mining failing cohorts…'}</div>
          {(st?.audit?.length ?? 0) > 0 && <AuditTimeline entries={st!.audit} />}
        </div>
      )}

      {state === 'failed' && (
        <div className="ma-banner ma-banner--critical" role="alert">
          <div className="ma-row"><IconAlert /><strong>Diagnostics failed</strong></div>
          <p>{st?.message || 'The analysis stopped before it produced a report.'} Use <strong>Re-run</strong> to try again.</p>
        </div>
      )}

      {report && <Verdict key={`v-${report.report_id}`} report={report} />}

      {state === 'input-required' && report && <RemediationBanner key={`d-${report.report_id}`} options={report.options} busy={busy} onApprove={approve} healthy={report.severity === 'healthy'} />}

      {state === 'working' && report && (
        <div className="ma-banner ma-banner--info" role="status"><div className="ma-row"><span className="ma-spinner" /><strong>Applying your decision</strong></div>
          <p className="ma-muted">Creating the Jira follow-ups and updating the Model Card changelog.</p></div>
      )}

      {state === 'completed' && st && (
        <div className="ma-banner ma-banner--success" role="status">
          <div className="ma-row"><IconCheck /><strong>Remediation recorded</strong></div>
          <ul style={{ margin: 'var(--ds-space-075) 0 0', paddingLeft: 'var(--ds-space-250)', display: 'grid', gap: 'var(--ds-space-025)' }}>
            {st.actions.map((a, i) => (
              <li key={i}><StatusLozenge tone={a.ok ? 'success' : a.skipped ? 'neutral' : 'critical'}>{a.ok ? 'Done' : a.skipped ? 'Not applied' : 'Failed'}</StatusLozenge> {a.action}{a.detail ? <span className="ma-caption"> · {a.detail}</span> : null}</li>
            ))}
          </ul>
          <p className="ma-caption" style={{ marginTop: 'var(--ds-space-100)' }}>Next: open <strong>SLA &amp; audit log</strong> below and press <strong>Verify Integrity</strong> to check the audit chain.</p>
        </div>
      )}

      {report && <EvidenceTabs report={report} audit={st?.audit ?? []} bridge={bridge} />}

      {report && <PrecedentCard precedent={st?.precedent} />}

      {report && <BlastRadius bridge={bridge} owner={report.sla.owner} />}

      <details className="ma-details">
        <summary><span className="ma-chevron"><IconChevron /></span>Other ways to run ModelAudit</summary>
        <ul>
          <li>This panel works on its own: run diagnostics and approve an option. No Rovo setup is needed.</li>
          <li>Assign the issue to <strong>ModelAudit</strong> and reply “Proceed with Option B” in the conversation (needs Rovo).</li>
          <li>In Rovo Chat, ask <strong>ModelAudit Advisor</strong> to explain the evidence. It never changes anything.</li>
          <li>Connect the <strong>ModelAudit MCP</strong> server from Rovo Studio to call the diagnostics, SLA and ledger tools.</li>
        </ul>
      </details>
    </div>
  );
}
