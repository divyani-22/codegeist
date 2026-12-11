import { useState } from 'react';
import type { Receipt } from '../../../../src/types/diagnostics';
import { shortHash } from './LedgerPanel';

/** Evidence receipt: fingerprints of the inputs and results, replayable with `python -m app.ml.verify`. */
export function ReceiptPanel({ receipt }: { receipt: Receipt }) {
  const [done, setDone] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(receipt.receipt_sha256).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }).catch(() => undefined);
  };
  return (
    <div className="ma-stack" style={{ gap: 8 }}>
      <div className="ma-row">
        <h3 style={{ margin: 0 }}>Evidence receipt</h3>
        <button className="ma-btn ma-btn--sm" style={{ marginLeft: 'auto' }} onClick={copy} aria-label="Copy receipt hash">
          {done ? 'Copied' : 'Copy hash'}
        </button>
      </div>
      <dl className="ma-receipt">
        <div><dt>Receipt</dt><dd className="ma-mono" title={receipt.receipt_sha256}>{shortHash(receipt.receipt_sha256)}</dd></div>
        <div><dt>Reference data</dt><dd className="ma-mono" title={receipt.reference_sha256}>{shortHash(receipt.reference_sha256)}</dd></div>
        <div><dt>Production data</dt><dd className="ma-mono" title={receipt.production_sha256}>{shortHash(receipt.production_sha256)}</dd></div>
        <div><dt>Result</dt><dd className="ma-mono" title={receipt.result_sha256}>{shortHash(receipt.result_sha256)}</dd></div>
      </dl>
      <p className="ma-caption" style={{ margin: 0 }}>
        SHA-256 of the inputs, thresholds and results. Replaying the analysis on the same data must give the same result, which makes edits detectable.
        This is a reproducibility check, not a signature: it does not say who ran it.
      </p>
    </div>
  );
}
