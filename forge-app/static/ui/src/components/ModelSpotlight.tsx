import type { MonitoredModel } from '../../../../src/types/diagnostics';
import { ExternalLink } from './ExternalLink';
import { HealthScoreRing } from './HealthScoreRing';
import { StatusLozenge } from './StatusLozenge';
import { severityLabel, severityTone, utcStamp } from './format';

/** The model that most needs a look: the lowest health score among the models that have been checked. */
export function pickSpotlight(models: MonitoredModel[]): MonitoredModel | null {
  const scored = models.filter((m) => m.healthScore !== null);
  if (!scored.length) return null;
  return [...scored].sort((a, b) => (a.healthScore ?? 0) - (b.healthScore ?? 0) || (b.slaBreaches ?? 0) - (a.slaBreaches ?? 0))[0];
}

export function ModelSpotlight({ model, opening, onInspect, onOpenIncident }: {
  model: MonitoredModel; opening: boolean; onInspect: () => void; onOpenIncident: () => void;
}) {
  const healthy = model.severity === 'healthy';
  const breaches = model.slaBreaches ?? 0;
  return (
    <aside className="ma-card ma-spot" aria-label={`Spotlight: ${model.modelName}`}>
      <div className="ma-spot__head">
        <span className="ma-label">{healthy ? 'Lowest health in the fleet' : 'Needs attention first'}</span>
      </div>
      <div className="ma-spot__body">
        <HealthScoreRing score={model.healthScore ?? 0} size={96} />
        <div className="ma-spot__name">
          <strong>{model.modelName}</strong> <span className="ma-pill">{model.modelVersion}</span>
        </div>
        <StatusLozenge tone={severityTone(model.severity)}>{severityLabel(model.severity)}</StatusLozenge>
        <dl className="ma-spot__facts">
          <div><dt>SLA breaches</dt><dd className={breaches > 0 ? 'is-bad' : ''}>{breaches}</dd></div>
          <div><dt>Owner</dt><dd>{model.sla.owner || '—'}</dd></div>
          <div><dt>Last check</dt><dd className="num">{utcStamp(model.lastCheck)}</dd></div>
          <div><dt>Open issues</dt><dd>{model.openIssues.length === 0 ? 'None' : model.openIssues.map((i) => <span key={i.key} className="ma-spot__issue"><ExternalLink href={i.url}>{i.key}</ExternalLink></span>)}</dd></div>
        </dl>
        {model.unwatched && (
          <div className="ma-spot__warn" role="status">
            <StatusLozenge tone="warning">No open incident</StatusLozenge>
            <button className="ma-btn ma-btn--sm ma-btn--primary" onClick={onOpenIncident} disabled={opening} aria-label={`Open incident for ${model.modelName}`}>
              {opening && <span className="ma-spinner" />}Open incident</button>
          </div>
        )}
        <div className="ma-row" style={{ gap: 'var(--ds-space-100)', justifyContent: 'center' }}>
          <button className="ma-btn ma-btn--sm" onClick={onInspect} aria-label={`Inspect ${model.modelName} details`}>Inspect</button>
          <ExternalLink href={model.url}>Model Card</ExternalLink>
        </div>
      </div>
    </aside>
  );
}
