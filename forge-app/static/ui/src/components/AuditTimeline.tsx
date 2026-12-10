import type { AuditEntry } from '../../../../src/types/diagnostics';
import { utcTime } from './format';

const WHO = { system: 'System', agent: 'ModelAudit', human: 'Engineer' } as const;

export function AuditTimeline({ entries }: { entries: AuditEntry[] }) {
  if (!entries.length) return <p className="ma-muted">No activity recorded yet.</p>;
  return (
    <ol className="ma-timeline">
      {entries.map((e, i) => (
        <li key={`${e.ts}-${i}`} data-actor={e.actor}>
          <div>{e.event}</div>
          <div className="ma-caption num">{WHO[e.actor]} · {utcTime(e.ts)}</div>
        </li>
      ))}
    </ol>
  );
}
