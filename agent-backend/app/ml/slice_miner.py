"""Cohort slice-failure miner: 1-way and 2-way slices ranked by explained excess error."""
from __future__ import annotations

from dataclasses import dataclass
from itertools import combinations
from typing import Optional

import numpy as np
import pandas as pd
from scipy import stats

from .drift_engine import performance_metrics
from .schemas import SliceFailure

MIN_SLICE_N = 30
MIN_LIFT = 1.5
ALPHA = 0.001


@dataclass(frozen=True)
class Predicate:
    column: str
    value: Optional[str]  # None => NULL

    def mask(self, df: pd.DataFrame) -> pd.Series:
        col = df[self.column]
        return col.isna() if self.value is None else (col.astype(str) == self.value) & col.notna()

    def __str__(self) -> str:
        return f"{self.column} = {'NULL' if self.value is None else self.value}"


def _candidates(
    prod: pd.DataFrame, slice_columns: list[str], null_columns: list[str], min_n: int
) -> list[Predicate]:
    preds: list[Predicate] = []
    for c in slice_columns:
        if c not in prod:
            continue
        for v, cnt in prod[c].dropna().astype(str).value_counts().items():
            if cnt >= min_n:
                preds.append(Predicate(c, str(v)))
    for c in null_columns:
        if c in prod and prod[c].isna().sum() >= min_n:
            preds.append(Predicate(c, None))
    return preds


def mine_slices(
    prod: pd.DataFrame,
    baseline_error_rate: float,
    baseline_precision: Optional[float],
    slice_columns: list[str],
    null_columns: Optional[list[str]] = None,
    target: str = "y_true",
    pred: str = "y_pred",
    top_k: int = 5,
    min_n: int = MIN_SLICE_N,
) -> list[SliceFailure]:
    n_total = len(prod)
    if n_total == 0:
        return []
    errors = (prod[target].to_numpy() != prod[pred].to_numpy())
    total_excess = errors.sum() - baseline_error_rate * n_total
    if total_excess <= 0:
        return []
    base = max(baseline_error_rate, 1e-4)

    preds = _candidates(prod, slice_columns, null_columns or [], min_n)
    masks = {p: p.mask(prod).to_numpy() for p in preds}
    combos: list[tuple[Predicate, ...]] = [(p,) for p in preds]
    for a, b in combinations(preds, 2):
        if a.column != b.column:
            combos.append((a, b))

    found = []
    for combo in combos:
        m = masks[combo[0]]
        for p in combo[1:]:
            m = m & masks[p]
        n = int(m.sum())
        if n < min_n:
            continue
        err = int(errors[m].sum())
        rate = err / n
        excess = err - base * n
        if excess <= 0 or rate < MIN_LIFT * base:
            continue
        pval = float(stats.binomtest(err, n, min(base, 0.999), alternative="greater").pvalue)
        if pval >= ALPHA:
            continue
        found.append({"combo": combo, "mask": m, "n": n, "err": err, "rate": rate, "excess": excess, "p": pval})

    # Prune: drop a parent if a more specific child explains >=80% of its excess;
    # drop a child if its parent survives and the child is not meaningfully worse.
    def is_child(c, p):
        return len(c["combo"]) > len(p["combo"]) and set(p["combo"]) <= set(c["combo"])

    keep = []
    for p in found:
        if any(is_child(c, p) and c["excess"] >= 0.8 * p["excess"] for c in found):
            continue
        keep.append(p)
    final = []
    for c in keep:
        parents = [p for p in keep if is_child(c, p)]
        if any(c["rate"] < 1.1 * p["rate"] for p in parents):
            continue
        final.append(c)

    # Greedy "explain away": repeatedly take the slice with the most excess errors on rows not yet
    # explained, so confounded overlaps of the root-cause cohort are not reported as separate failures.
    covered = np.zeros(n_total, bool)
    chosen = []
    pool = list(final)
    while pool and len(chosen) < top_k:
        best = None
        for c in pool:
            m = c["mask"] & ~covered
            n_r = int(m.sum())
            if n_r < min_n:
                continue
            err_r = int(errors[m].sum())
            excess_r = err_r - base * n_r
            if excess_r <= 0 or err_r / n_r < MIN_LIFT * base:
                continue
            pv = float(stats.binomtest(err_r, n_r, min(base, 0.999), alternative="greater").pvalue)
            if pv >= ALPHA:
                continue
            if best is None or excess_r > best[0]:
                best = (excess_r, c, pv)
        if best is None:
            break
        excess_r, c, pv = best
        covered |= c["mask"]
        pool.remove(c)
        chosen.append((c, excess_r, pv))

    out: list[SliceFailure] = []
    for s, excess_r, pv in chosen:
        sub = prod[s["mask"]]
        pm = performance_metrics(sub[target], sub[pred])
        out.append(
            SliceFailure(
                description=" & ".join(str(p) for p in s["combo"]),
                predicates=[str(p) for p in s["combo"]],
                traffic_pct=round(100 * s["n"] / n_total, 2),
                n=s["n"],
                precision=pm.precision if (sub[pred] == 1).any() else None,
                recall=pm.recall if (sub[target] == 1).any() else None,
                f1=pm.f1,
                error_rate=round(s["rate"], 4),
                baseline_error_rate=round(baseline_error_rate, 4),
                baseline_precision=baseline_precision,
                error_concentration=round(float(np.clip(excess_r / total_excess, 0, 1)), 4),
                p_value=float(f"{pv:.3e}"),
            )
        )
    return out
