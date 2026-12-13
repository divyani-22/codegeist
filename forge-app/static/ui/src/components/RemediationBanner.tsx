import { useId, useState } from 'react';
import type { RemediationId, RemediationOption } from '../../../../src/types/diagnostics';
import { IconAlert } from './Icons';
import { StatusLozenge } from './StatusLozenge';

const EFFECT: Record<RemediationId, (o: RemediationOption) => string> = {
  rollback: (o) => `Creates a high-priority subtask, adds label ${o.label} and logs an incident entry on the Model Card.`,
  patch_retrain: (o) => `Creates ${o.subtasks.length} subtasks, adds label ${o.label} and logs root cause and next steps on the Model Card.`,
  monitor: (o) => `Comments the rationale, adds label ${o.label} and logs an SLA exception on the Model Card.`,
};
const SHORT: Record<RemediationId, string> = { rollback: 'Rollback', patch_retrain: 'Patch & retrain', monitor: 'Accept & monitor' };

/** The human gate. Pick one option, then approve it: a single deliberate action, never a stray click. */
export function RemediationBanner({ options, busy, onApprove, healthy = false }: { options: RemediationOption[]; busy: boolean; onApprove: (id: RemediationId) => void; healthy?: boolean }) {
  const initial = options.find((o) => o.recommended)?.id ?? options[0]?.id;
  const [pick, setPick] = useState<RemediationId | undefined>(initial);
  const name = useId();
  const chosen = options.find((o) => o.id === pick);
  return (
    <section className="ma-decision" aria-labelledby={`${name}-h`}>
      <div className="ma-decision__head">
        <IconAlert />
        <div className="ma-grow">
          <div className="ma-row"><strong id={`${name}-h`}>{healthy ? 'Confirm how to close this check' : 'Your decision is needed'}</strong><StatusLozenge tone="warning">Awaiting approval</StatusLozenge></div>
          <p className="ma-muted" style={{ margin: '2px 0 0' }}>{healthy
            ? 'The model is healthy, so Accept and monitor is recommended: it records the check and changes nothing else.'
            : 'ModelAudit has paused. Nothing changes in Jira or Confluence until you approve.'}</p>
        </div>
      </div>
      <div className="ma-decision__body">
        <fieldset>
          <legend className="ma-sr">Remediation options</legend>
          {options.map((o, i) => (
            <label key={o.id} className="ma-choice">
              <input type="radio" name={name} value={o.id} checked={pick === o.id} onChange={() => setPick(o.id)} disabled={busy} />
              <span className="ma-choice__title">Option {'ABC'[i]}: {o.title}{o.recommended && <StatusLozenge tone="info">Recommended</StatusLozenge>}</span>
              <span className="ma-choice__desc">{o.summary}</span>
              <span className="ma-choice__do">{EFFECT[o.id](o)}</span>
            </label>
          ))}
        </fieldset>
        <div className="ma-decision__foot">
          <button className="ma-btn ma-btn--primary" disabled={busy || !chosen} onClick={() => chosen && onApprove(chosen.id)}>
            {busy && <span className="ma-spinner" />}{chosen ? `Approve ${SHORT[chosen.id]}` : 'Choose an option'}
          </button>
          <span className="ma-caption">Runs once. Recorded in the audit ledger with your name.</span>
        </div>
      </div>
    </section>
  );
}
