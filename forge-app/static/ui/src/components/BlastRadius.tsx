import { useEffect, useState } from 'react';
import type { BlastRadiusView } from '../../../../src/types/diagnostics';
import type { Bridge } from '../api/forgeBridge';

/** "Blast Radius & Owners". The Teamwork Graph lozenge only appears when the data really came from the graph. */
export function BlastRadius({ bridge, owner }: { bridge: Bridge; owner: string | null }) {
  const [d, setD] = useState<BlastRadiusView | null>(null);
  useEffect(() => {
    let live = true;
    bridge.call<BlastRadiusView>('twg.blastRadius', { owner }).then((r) => live && setD(r)).catch(() => live && setD(null));
    return () => { live = false; };
  }, [bridge, owner]);
  if (!d) return null;
  const isLive = d.source === 'teamwork-graph-live';
  return (
    <section className="ma-card" aria-label="Blast radius and owners">
      <div className="ma-card__head">
        <h3 style={{ margin: 0 }}>Blast Radius &amp; Owners</h3>
        {isLive && <span className="ma-lozenge ma-lozenge--twg">Teamwork Graph</span>}
      </div>
      <div className="ma-card__body ma-stack" style={{ gap: 8 }}>
        <div>
          <div className="ma-label">Owning teams</div>
          {d.owningTeams.length === 0 ? <span className="ma-muted">No owner found</span> : d.owningTeams.map((t) => (
            <div key={t.name}>{t.name}{t.memberCount !== null && <span className="ma-caption"> · {t.memberCount} members</span>}</div>))}
        </div>
        <div>
          <div className="ma-label">Recommended reviewers</div>
          {d.recommendedReviewers.length === 0 ? <span className="ma-muted">None identified</span> : d.recommendedReviewers.map((r) => (
            <div key={r.accountId ?? r.displayName}>{r.displayName} <span className="ma-caption">· {r.reason}</span></div>))}
        </div>
        {!isLive && <p className="ma-caption" style={{ margin: 0 }}>Derived from Jira and the Model Card. Teamwork Graph: {d.twgConnectivity.detail}.</p>}
      </div>
    </section>
  );
}
