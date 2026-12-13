# Real-data demo: credit-card fraud, day 1 vs day 2

Two CSVs for **Upload CSV Check** on the ModelAudit project page (`reference.csv`, `production.csv`).
They are built from a real, public dataset, not from the synthetic scenarios.

## Source and licence
* Machine Learning Group, ULB / Worldline: *Credit Card Fraud Detection* (European cardholders, September 2013,
  284,807 transactions, 492 frauds). Database contents under the Open Database Licence (DbCL 1.0).
* Cite: Dal Pozzolo, Caelen, Johnson, Bontempi. *Calibrating Probability with Undersampling for Unbalanced Classification.* IEEE SSCI 2015.
* Download: Kaggle "Credit Card Fraud Detection", or the identical mirror
  `https://storage.googleapis.com/download.tensorflow.org/data/creditcard.csv`.
  Source SHA-256: `76274b691b16a6c49d3f159c883398e03ccd6d1ee12d9d8ee38f4b4b98551a89` (see `provenance.json`).

## How the files were made (`scripts/prepare_real_dataset.py`, deterministic)
| Window | Time column | Use |
|---|---|---|
| train | 0 to 12 h | fits a plain logistic regression, offline (not part of the app) |
| reference | 12 to 24 h | known-good baseline |
| production | 24 to 48 h | day two, after "release" |

Columns: `y_true`, `y_pred` (score >= 0.30), `y_score`, `amount`, `amount_band` (derived cohort column) and the 7 model inputs
chosen from the training window (`V4 V14 V26 V9 V27 V21 V6`, plus `amount` in log form inside the model).

## Honest caveats (state these in the demo)
* **Negatives are down-sampled.** All fraud rows are kept; legitimate rows are kept at 15% in *both* windows so each file stays under the 2 MB Forge limit.
  Drift and the relative precision change stay valid, but absolute precision is higher than on full traffic (about 6.7x fewer false positives).
* `V1..V28` are anonymised PCA components. There is no business meaning behind them, so do not describe the drift as "a device" or "a region".
* The model is a simple baseline built for this demo. It is not a production fraud model.
* Day-two data genuinely differs from day one; nothing was injected. Results are whatever the engine finds.

## What ModelAudit reports (Model Card values: min precision 0.95, max PSI 0.20)
Health 60/100, precision 0.975 to 0.879 (9.8% relative drop), 2 SLA breaches (precision, and PSI 0.208 on V4);
V4, V26 and V21 drift. No single failing cohort is isolated, and the tool says so.

Regenerate: `python scripts/prepare_real_dataset.py path/to/creditcard.csv` (needs pandas, numpy, scikit-learn).
