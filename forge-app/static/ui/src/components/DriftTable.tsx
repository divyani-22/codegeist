import { Fragment, useState } from 'react';
import type { FeatureDrift } from '../../../../src/types/diagnostics';
import { IconChevron } from './Icons';
import { Histogram } from './Histogram';
import { StatusLozenge } from './StatusLozenge';
import { pctPts, pval, severityTone, statusLabel } from './format';

export function DriftTable({ drift }: { drift: FeatureDrift[] }) {
  const [open, setOpen] = useState<string | null>(drift[0] && drift[0].status !== 'healthy' ? drift[0].feature : null);
  return (
    <div className="ma-table-wrap">
      <table className="ma-table">
        <caption className="ma-sr">Feature drift, sorted by severity. Select a row to compare reference and production distributions.</caption>
        <thead>
          <tr>
            <th scope="col">Feature</th><th scope="col">Type</th>
            <th scope="col" className="num">PSI</th><th scope="col" className="num">KS / Chi² p</th>
            <th scope="col" className="num">Null Δ</th><th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {drift.map((d) => {
            const isOpen = open === d.feature;
            return (
              <Fragment key={d.feature}>
                <tr className={`is-expandable ${isOpen ? 'is-open' : ''}`} onClick={() => setOpen(isOpen ? null : d.feature)}>
                  <td>
                    <button className="ma-linkbtn" aria-expanded={isOpen} aria-controls={`drift-${d.feature}`} onClick={(e) => { e.stopPropagation(); setOpen(isOpen ? null : d.feature); }}>
                      <span className="ma-chevron"><IconChevron /></span>
                      <span className="ma-mono">{d.feature}</span>
                    </button>
                  </td>
                  <td className="ma-muted">{d.kind === 'numeric' ? 'Numeric' : 'Categorical'}</td>
                  <td className="num">{d.psi.toFixed(3)}</td>
                  <td className="num">{d.test_name === 'KS' ? 'KS' : 'χ²'} {pval(d.p_value)}</td>
                  <td className="num">{d.null_delta === 0 ? '0.0 pts' : pctPts(d.null_delta)}</td>
                  <td><StatusLozenge tone={severityTone(d.status)}>{statusLabel(d.status)}</StatusLozenge></td>
                </tr>
                {(
                  <tr aria-hidden={!isOpen}><td colSpan={6} style={{ padding: 0, borderBottomWidth: isOpen ? undefined : 0 }}>
                    <div className="ma-collapse" data-open={isOpen} id={`drift-${d.feature}`}><div><div className="ma-expand">
                      <Histogram d={d} />
                      <p className="ma-caption" style={{ margin: '8px 0 0' }}>
                        {d.kind === 'numeric'
                          ? `Wasserstein ${d.wasserstein?.toFixed(3)} · mean shift ${d.mean_shift?.toFixed(2)}σ · std shift ${((d.std_shift ?? 0) * 100).toFixed(1)}%`
                          : `Jensen–Shannon ${d.js_divergence?.toFixed(3)}${d.unseen_categories.length ? ` · unseen: ${d.unseen_categories.join(', ')}` : ''}`}
                        {` · null rate ${(d.null_rate_reference * 100).toFixed(1)}% → ${(d.null_rate_production * 100).toFixed(1)}%`}
                      </p>
                    </div></div></div>
                  </td></tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
