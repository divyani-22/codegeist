import type { Precedent } from '../../../../src/types/diagnostics';
import { ExternalLink } from './ExternalLink';
import { StatusLozenge } from './StatusLozenge';

const DECISION = { rollback: 'Rollback', patch_retrain: 'Patch & retrain', monitor: 'Accept & monitor' } as const;

/** What the team has already done about this model, taken from Jira and Confluence. Nothing here is inferred. */
export function PrecedentCard({ precedent }: { precedent: Precedent | null | undefined }) {
  if (!precedent) return null;
  const empty = precedent.incidents.length === 0 && precedent.pages.length === 0;
  return (
    <section className="ma-card" aria-label="Earlier incidents and decisions">
      <div className="ma-card__head"><h3 style={{ margin: 0 }}>Earlier incidents &amp; decisions</h3><span className="ma-caption">From Jira and Confluence</span></div>
      <div className="ma-card__body ma-stack" style={{ gap: 8 }}>
        {empty && <p className="ma-muted" style={{ margin: 0 }}>No earlier incidents or related pages mention {precedent.model}.{precedent.errors?.length ? ` (${precedent.errors.join('; ')})` : ''}</p>}
        {precedent.headline && <p style={{ margin: 0 }}>{precedent.headline}</p>}
        {precedent.incidents.map((i) => (
          <div key={i.key} className="ma-row" style={{ gap: 8, flexWrap: 'nowrap', alignItems: 'flex-start' }}>
            <div className="ma-grow" style={{ minWidth: 0 }}>
              {i.url ? <ExternalLink href={i.url}><strong>{i.key}</strong></ExternalLink> : <strong>{i.key}</strong>} <span className="ma-muted">{i.summary}</span>
              <div className="ma-caption">{i.created ?? ''}{i.decision && i.next ? ` · Next incident on this model: ${i.next.isThis ? 'this one' : i.next.key}, ${i.next.days} day${i.next.days === 1 ? '' : 's'} later` : ''}</div>
            </div>
            <div className="ma-row" style={{ gap: 4, flexShrink: 0 }}>
              {i.decision && <StatusLozenge tone="info">{DECISION[i.decision]}</StatusLozenge>}
              <StatusLozenge tone={i.done ? 'success' : 'neutral'}>{i.status}</StatusLozenge>
            </div>
          </div>))}
        {precedent.pages.length > 0 && (
          <div>
            <div className="ma-label">Related Confluence pages</div>
            {precedent.pages.map((p) => <div key={p.url}><ExternalLink href={p.url}>{p.title}</ExternalLink></div>)}
          </div>)}
      </div>
    </section>
  );
}
