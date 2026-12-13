import { healthColor } from './format';
import { useCountUp } from './motion';

/** Health ring. The arc draws in and the number counts up when a new score arrives (once per score). */
export function HealthScoreRing({ score, size = 44, animate = true }: { score: number; size?: number; animate?: boolean }) {
  const shown = useCountUp(animate ? score : score, animate ? 700 : 1);
  const stroke = size >= 56 ? 6 : 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg className="ma-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Health score ${score} out of 100`}>
      <circle className="ma-ring__track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
      <circle className="ma-ring__value" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
        style={{ stroke: healthColor(score) }} strokeDasharray={c} strokeDashoffset={c * (1 - shown / 100)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text className="ma-ring__label" x="50%" y="50%" textAnchor="middle" dominantBaseline="central" fontSize={size * 0.3} aria-hidden="true">{shown}</text>
    </svg>
  );
}
