import type { PillarScore } from '../../../../src/types/diagnostics';
import { healthColor, healthText } from './format';

/** Each pillar's track is its weight in the score: filled = points kept, tinted = points lost. */
export function PillarChart({ pillars }: { pillars: PillarScore[] }) {
  const maxW = Math.max(...pillars.map((p) => p.weight));
  return (
    <ul className="ma-pillars" aria-label="Health score by pillar">
      {pillars.map((p) => (
        <li key={p.name} className="ma-pillar">
          <span className="ma-pillar__name">{p.name}</span>
          <span className="ma-pillar__track" style={{ width: `${(p.weight / maxW) * 100}%` }} role="img"
            aria-label={`${p.name}: ${p.points.toFixed(1)} of ${p.weight} points kept`}>
            <span className="ma-pillar__lost" />
            <span className="ma-pillar__kept" style={{ width: `${p.score * 100}%`, background: healthColor(p.score * 100) }} />
          </span>
          <span className="ma-pillar__value num" style={{ color: healthText(p.score * 100) }}>
            {p.points.toFixed(1)}<span className="ma-caption"> / {p.weight}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
