import { useEffect, useRef, useState } from 'react';
import type { Timeline, TimelinePoint } from '../../../../src/types/diagnostics';
import { pct } from './format';

const H = 168;
const STRIP = 30;
const PAD = { l: 38, r: 10, t: 14, b: 22 };

/** Production precision per day (or hour) against the reference level and the Model Card minimum, with the detected onset. */
export function TimelineChart({ timeline: tl }: { timeline: Timeline }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pts = tl.points;
  const vals = pts.map((p) => p.precision).filter((v): v is number => v !== null);
  if (vals.length < 2) return <div className="ma-banner ma-banner--info">Not enough data per {tl.granularity} to draw a timeline.</div>;
  const lo = Math.max(0, Math.floor((Math.min(...vals, tl.min_precision, tl.reference_precision) - 0.04) * 20) / 20);
  const hi = 1;
  const iw = w - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const step = iw / pts.length;
  const x = (i: number) => PAD.l + step * (i + 0.5);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * ih;
  const ticks = [lo, (lo + hi) / 2, hi];

  // Break the line at gaps (null precision) so missing buckets are never interpolated.
  const segs: string[] = [];
  let cur = '';
  pts.forEach((p, i) => {
    if (p.precision === null) { if (cur) segs.push(cur); cur = ''; return; }
    cur += `${cur ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.precision).toFixed(1)}`;
  });
  if (cur) segs.push(cur);

  const onsetIdx = tl.onset ? pts.findIndex((p) => p.bucket === tl.onset) : -1;
  const every = Math.ceil(pts.length / Math.max(2, Math.floor(iw / 64)));
  const hasCohort = !!tl.cohort && pts.some((p) => (p.cohort_traffic_pct ?? 0) > 0);
  const maxShare = Math.max(1, ...pts.map((p) => p.cohort_traffic_pct ?? 0));
  const a: TimelinePoint | null = active !== null ? pts[active] : null;
  const unit = tl.granularity === 'day' ? 'day' : 'hour';

  return (
    <figure className="ma-viz" aria-label={`Production precision by ${unit}`}>
      <figcaption className="ma-viz__head">
        <strong>{tl.onset && onsetIdx >= 0 ? `Degradation began ${pts[onsetIdx].label}` : `Precision by ${unit}: no sustained degradation`}</strong>
        <span className="ma-caption"> · {tl.onset ? 'error rate stays above the reference baseline from here on' : 'error rate stayed within noise of the reference baseline'}</span>
      </figcaption>
      <div className="ma-tl__legend ma-caption" aria-hidden="true">
        <span><i className="ma-tl__sw ma-tl__sw--line" />Production precision</span>
        <span><i className="ma-tl__sw ma-tl__sw--ref" />Reference {tl.reference_precision.toFixed(3)}</span>
        <span><i className="ma-tl__sw ma-tl__sw--sla" />Model Card min {tl.min_precision.toFixed(2)}</span>
      </div>
      <div className="ma-tl__readout" aria-live="off">
        {a ? (
          <>
            <strong>{a.label}</strong>
            {a.n === 0 ? ' · no rows' : <>
              {' · precision '}<strong>{a.precision === null ? 'n/a (too few rows)' : a.precision.toFixed(3)}</strong>
              {' · '}{a.n.toLocaleString()} rows · error rate {pct(a.error_rate)}
              {a.cohort_traffic_pct !== null && a.cohort_traffic_pct > 0 && ` · failing cohort ${a.cohort_traffic_pct.toFixed(0)}% of traffic`}
            </>}
          </>
        ) : <span className="ma-caption">Hover or focus a {unit} for details</span>}
      </div>
      <div ref={wrap} style={{ width: '100%', minWidth: 0, overflow: 'hidden' }}>
        <svg style={{ display: 'block' }} width={w} height={H + (hasCohort ? STRIP + 8 : 0)} role="group" aria-label={`Precision by ${unit}, ${pts.length} points`} onMouseLeave={() => setActive(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="ma-tl__grid" x1={PAD.l} x2={w - PAD.r} y1={y(t)} y2={y(t)} />
              <text className="ma-chart-text" x={PAD.l - 6} y={y(t) + 4} textAnchor="end">{t.toFixed(2)}</text>
            </g>
          ))}
          <line className="ma-tl__ref" x1={PAD.l} x2={w - PAD.r} y1={y(tl.reference_precision)} y2={y(tl.reference_precision)} />
          <line className="ma-tl__sla" x1={PAD.l} x2={w - PAD.r} y1={y(tl.min_precision)} y2={y(tl.min_precision)} />
          {onsetIdx >= 0 && (
            <g>
              <rect className="ma-tl__after" x={x(onsetIdx) - step / 2} y={PAD.t} width={Math.max(0, w - PAD.r - (x(onsetIdx) - step / 2))} height={ih} />
              <line className="ma-tl__onset" x1={x(onsetIdx) - step / 2} x2={x(onsetIdx) - step / 2} y1={PAD.t - 4} y2={PAD.t + ih} />
            </g>
          )}
          {segs.map((d, i) => <path key={i} className="ma-tl__line" d={d} pathLength={1} />)}
          {pts.map((p, i) => p.precision !== null && (
            <circle key={p.bucket} className={`ma-tl__dot ${p.precision < tl.min_precision ? 'is-bad' : ''} ${active === i ? 'is-active' : ''}`} cx={x(i)} cy={y(p.precision)} r={active === i ? 5 : 3} />
          ))}
          {hasCohort && (
            <g transform={`translate(0 ${H + 4})`}>
              {pts.map((p, i) => {
                const v = p.cohort_traffic_pct ?? 0;
                const bh = (v / maxShare) * (STRIP - 6);
                return <rect key={p.bucket} className="ma-tl__share" x={x(i) - Math.max(1, step * 0.3)} width={Math.max(2, step * 0.6)} y={STRIP - bh} height={Math.max(bh, v > 0 ? 1 : 0)} rx="1" />;
              })}
              <line className="ma-tl__grid" x1={PAD.l} x2={w - PAD.r} y1={STRIP} y2={STRIP} />
              <text className="ma-chart-text" x={PAD.l - 6} y={12} textAnchor="end">{maxShare.toFixed(0)}%</text>
            </g>
          )}
          {pts.map((p, i) => ((i % every === 0 && pts.length - 1 - i >= Math.ceil(every / 2)) || i === pts.length - 1) && (
            <text key={p.bucket} className="ma-chart-text" x={x(i)} y={H - 4} textAnchor="middle">{p.label}</text>
          ))}
          {pts.map((p, i) => (
            <rect key={p.bucket} className="ma-tl__hit" x={PAD.l + step * i} y={PAD.t} width={step} height={ih} tabIndex={0} role="img"
              aria-label={`${p.label}: ${p.n === 0 ? 'no rows' : `precision ${p.precision === null ? 'not available, too few rows' : p.precision.toFixed(3)}, ${p.n} rows, error rate ${pct(p.error_rate)}`}`}
              onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} />
          ))}
        </svg>
      </div>
      {hasCohort && <p className="ma-caption" style={{ margin: 0 }}>Lower strip: share of each {unit}’s traffic in <span className="ma-mono">{tl.cohort}</span>.</p>}
    </figure>
  );
}
