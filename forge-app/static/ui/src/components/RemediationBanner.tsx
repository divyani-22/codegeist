import type { RemediationId, RemediationOption } from '../../../../src/types/diagnostics';
import { IconAlert } from './Icons';
import { StatusLozenge } from './StatusLozenge';

const EFFECT: Record<RemediationId, (o: RemediationOption) => string> = {
  rollback: (o) => `Creates a high-priority subtask, adds label ${o.label}, logs an incident entry on the Model Card.`,
  patch_retrain: (o) => `Creates ${o.subtasks.length} subtasks, adds label ${o.label}, logs root cause and next steps on the Model Card.`,
  monitor: (o) => `Comments the rationale, adds label ${o.label}, logs an SLA exception on the Model Card.`,
};
const SHORT: Record<RemediationId, string> = { rollback: 'Rollback', patch_retrain: 'Patch & retrain', monitor: 'Accept & monitor' };

export function RemediationBanner({ options, busy, onApprove }: { options: RemediationOption[]; busy: boolean; onApprove: (id: RemediationId) => void }) {
  return (
    <section className="ma-banner ma-banner--warning" aria-label="Decision required">
      <div className="ma-row">
        <IconAlert />
        <strong>Your decision is needed</strong>
        <StatusLozenge tone="warning">Awaiting approval</StatusLozenge>
      </div>
      <p className="ma-muted" style={{ margin: '4px 0 0' }}>ModelAudit has paused. Choose how to proceed; the actions below run once, on approval.</p>
      <div className="ma-options">
        {options.map((o, i) => (
          <div key={o.id} className={`ma-option ${o.recommended ? 'ma-option--rec' : ''}`}>
            <div className="ma-option__title">
              Option {'ABC'[i]} · {o.title} {o.recommended && <StatusLozenge tone="info">Recommended</StatusLozenge>}
            </div>
            <div className="ma-option__desc">{o.summary}</div>
            <div className="ma-option__do">{EFFECT[o.id](o)}</div>
            <button className={`ma-btn ${o.recommended ? 'ma-btn--primary' : ''}`} disabled={busy} onClick={() => onApprove(o.id)}>
              {busy ? <span className="ma-spinner" /> : null}{SHORT[o.id]}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
