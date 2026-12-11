"""Build the real-data demo files for ModelAudit's CSV check from the public ULB credit-card fraud dataset.

Source : Machine Learning Group, ULB / Worldline. Kaggle "Credit Card Fraud Detection"
         (Open Database License 1.0, database contents under DbCL 1.0). 284,807 transactions over two days,
         492 frauds. Please cite: Dal Pozzolo et al., "Calibrating Probability with Undersampling for
         Unbalanced Classification", IEEE SSCI 2015.
Mirror : https://storage.googleapis.com/download.tensorflow.org/data/creditcard.csv (identical file)

What this script does (everything is deterministic, seed 7):
  1. Splits the two days by the dataset's own `Time` column (seconds since the first transaction):
        train      0h-12h   -> fit a plain logistic regression (offline, not shipped)
        reference 12h-24h   -> "validation window", the known-good baseline
        production 24h-48h  -> day two, what the model sees after "release"
  2. Scores every transaction with that model and writes y_true, y_pred, y_score and the model's input features.
  3. Keeps ALL fraud rows and a fixed random fraction of legitimate rows (default 15%) in BOTH windows so that each
     CSV fits the 2 MB Forge invocation limit. Because the same fraction is used in both windows, drift and
     relative precision changes remain meaningful, but absolute precision is higher than it would be on full
     traffic. This is stated in the dataset README.
  4. Adds one derived categorical cohort column, `amount_band`, so the slice miner has human-readable cohorts.
     (The V1..V28 columns are anonymised PCA components: there is no domain meaning to claim for them.)

Usage:
    python scripts/prepare_real_dataset.py path/to/creditcard.csv
Requires: pandas, numpy, scikit-learn (only this script; the backend does not need scikit-learn).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

SEED = 7
TRAIN_END, REF_END = 12 * 3600, 24 * 3600
N_FEATURES = 8
THRESHOLD = 0.30
OUT = Path(__file__).resolve().parent.parent / "datasets" / "real" / "ulb_creditcard"


def amount_band(a: pd.Series) -> pd.Series:
    return pd.cut(a, [-0.01, 10, 100, 500, 1e9], labels=["<10", "10-100", "100-500", "500+"]).astype(str)


def main(src: str, keep: float) -> None:
    raw = pd.read_csv(src)
    need = {"Time", "Amount", "Class"} | {f"V{i}" for i in range(1, 29)}
    if not need.issubset(raw.columns):
        sys.exit("not the ULB creditcard.csv (missing columns)")
    sha = hashlib.sha256(Path(src).read_bytes()).hexdigest()

    raw["log_amount"] = np.log1p(raw["Amount"])
    train = raw[raw.Time < TRAIN_END]
    cand = [f"V{i}" for i in range(1, 29)] + ["log_amount"]
    # Pick the strongest inputs from the training window only (no peeking at later windows).
    sel = LogisticRegression(max_iter=3000, C=0.1).fit((train[cand] - train[cand].mean()) / train[cand].std(), train.Class)
    coef = pd.Series(np.abs(sel.coef_[0]), index=cand).sort_values(ascending=False)
    feats = list(coef.index[:N_FEATURES])
    if "log_amount" not in feats:
        feats[-1] = "log_amount"
    model = LogisticRegression(max_iter=3000, C=0.1).fit(train[feats], train.Class)

    raw["y_score"] = model.predict_proba(raw[feats])[:, 1]
    raw["y_pred"] = (raw["y_score"] >= THRESHOLD).astype(int)
    raw["y_true"] = raw["Class"].astype(int)
    raw["amount_band"] = amount_band(raw["Amount"])
    raw["amount"] = raw["Amount"].round(2)

    rng = np.random.default_rng(SEED)

    def window(lo: float, hi: float) -> pd.DataFrame:
        w = raw[(raw.Time >= lo) & (raw.Time < hi)]
        mask = (w.y_true == 1) | (rng.random(len(w)) < keep)
        return w[mask].sample(frac=1.0, random_state=SEED).reset_index(drop=True)

    ref, prod = window(TRAIN_END, REF_END), window(REF_END, 10**9)
    cols = ["y_true", "y_pred", "y_score", "amount", "amount_band"] + [f for f in feats if f != "log_amount"]
    OUT.mkdir(parents=True, exist_ok=True)
    meta = {"source_sha256": sha, "seed": SEED, "keep_legit_fraction": keep, "threshold": THRESHOLD,
            "model_inputs": feats, "columns": cols}
    for name, df in (("reference", ref), ("production", prod)):
        out = df[cols].copy()
        for c in out.select_dtypes("float").columns:
            out[c] = out[c].round(4)
        p = OUT / f"{name}.csv"
        out.to_csv(p, index=False)
        meta[name] = {"rows": len(out), "fraud": int(out.y_true.sum()), "bytes": p.stat().st_size,
                      "precision": round(float(((out.y_pred == 1) & (out.y_true == 1)).sum() / max(1, (out.y_pred == 1).sum())), 3),
                      "recall": round(float(((out.y_pred == 1) & (out.y_true == 1)).sum() / max(1, out.y_true.sum())), 3)}
        if p.stat().st_size > 2 * 1024 * 1024:
            sys.exit(f"{p.name} is over 2 MB: lower --keep")
    (OUT / "provenance.json").write_text(json.dumps(meta, indent=2))
    print(json.dumps(meta, indent=2))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("csv")
    ap.add_argument("--keep", type=float, default=0.15, help="fraction of legitimate rows kept per window")
    a = ap.parse_args()
    main(a.csv, a.keep)
