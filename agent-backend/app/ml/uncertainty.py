"""Bootstrap confidence interval for the precision drop between reference and production.

Row bootstrap implemented as a multinomial draw over the four confusion cells (statistically the same as resampling
rows, but fast). Seeded, so the same input always gives the same interval. This is informational: it does not change
the severity or the SLA checks, it tells the reader whether the observed drop could be sampling noise.
"""
from __future__ import annotations

from typing import Optional

import numpy as np
import pandas as pd

from .schemas import Confidence

MIN_PREDICTED_POSITIVES = 30
N_BOOT = 2000
SEED = 20260101
ALPHA = 0.05


def _cells(df: pd.DataFrame) -> tuple[np.ndarray, int]:
    t, p = df["y_true"].to_numpy().astype(int), df["y_pred"].to_numpy().astype(int)
    c = np.array([((p == 1) & (t == 1)).sum(), ((p == 1) & (t == 0)).sum(), ((p == 0) & (t == 1)).sum(), ((p == 0) & (t == 0)).sum()])
    return c, int(c.sum())


def _boot_precision(df: pd.DataFrame, rng: np.random.Generator) -> np.ndarray:
    c, n = _cells(df)
    draws = rng.multinomial(n, c / n, size=N_BOOT)
    pp = draws[:, 0] + draws[:, 1]
    return np.divide(draws[:, 0], pp, out=np.full(N_BOOT, np.nan), where=pp > 0)


def precision_drop_confidence(ref: pd.DataFrame, prod: pd.DataFrame) -> Confidence:
    (rc, _), (pc, _) = _cells(ref), _cells(prod)
    ref_pp, prod_pp = int(rc[0] + rc[1]), int(pc[0] + pc[1])
    if min(ref_pp, prod_pp) < MIN_PREDICTED_POSITIVES:
        return Confidence(
            verdict="insufficient_data", reference_predicted_positives=ref_pp, production_predicted_positives=prod_pp,
            drop_ci_pp=None, reason=f"Needs at least {MIN_PREDICTED_POSITIVES} predicted positives on each side "
                                    f"(reference {ref_pp}, production {prod_pp}); no verdict is given.",
        )
    rng = np.random.default_rng(SEED)
    b_ref, b_prod = _boot_precision(ref, rng), _boot_precision(prod, rng)
    drop = (b_ref - b_prod) * 100
    drop = drop[~np.isnan(drop)]
    lo, hi = (float(x) for x in np.quantile(drop, [ALPHA / 2, 1 - ALPHA / 2]))

    def ci(b: np.ndarray) -> tuple[float, float]:
        q = np.nanquantile(b, [ALPHA / 2, 1 - ALPHA / 2])
        return (round(float(q[0]), 4), round(float(q[1]), 4))
    return Confidence(
        verdict="confirmed" if lo > 0 else "not_confirmed", reference_predicted_positives=ref_pp,
        production_predicted_positives=prod_pp, drop_ci_pp=(round(lo, 2), round(hi, 2)),
        reference_precision_ci=ci(b_ref), production_precision_ci=ci(b_prod),
        reason=None if lo > 0 else "The 95% interval of the precision drop includes zero, so the drop may be sampling noise.",
    )
