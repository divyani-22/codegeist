"""Deterministic feature-drift statistics: PSI, KS, Wasserstein, Chi-square, JS divergence, null deltas."""
from __future__ import annotations

import math
from typing import Iterable, Optional

import numpy as np
import pandas as pd
from scipy import stats
from scipy.spatial.distance import jensenshannon

from .schemas import FeatureDrift, PerformanceMetrics, Severity, SlaThresholds

EPS = 1e-4
NULL_LABEL = "NULL"
N_BINS = 10


# ---------------------------------------------------------------- performance
def performance_metrics(y_true: Iterable, y_pred: Iterable) -> PerformanceMetrics:
    yt = np.asarray(list(y_true) if not hasattr(y_true, "to_numpy") else y_true.to_numpy(), dtype=int)
    yp = np.asarray(list(y_pred) if not hasattr(y_pred, "to_numpy") else y_pred.to_numpy(), dtype=int)
    n = int(len(yt))
    if n == 0:
        return PerformanceMetrics(precision=0, recall=0, f1=0, accuracy=0, error_rate=0, positive_rate=0, n=0)
    tp = int(((yt == 1) & (yp == 1)).sum())
    fp = int(((yt == 0) & (yp == 1)).sum())
    fn = int(((yt == 1) & (yp == 0)).sum())
    precision = tp / (tp + fp) if (tp + fp) else 0.0
    recall = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0
    acc = float((yt == yp).mean())
    return PerformanceMetrics(
        precision=round(precision, 4), recall=round(recall, 4), f1=round(f1, 4),
        accuracy=round(acc, 4), error_rate=round(1 - acc, 4),
        positive_rate=round(float(yp.mean()), 4), n=n,
    )


def expected_calibration_error(y_true: np.ndarray, y_score: np.ndarray, bins: int = 10) -> float:
    y_true = np.asarray(y_true, dtype=float)
    y_score = np.clip(np.asarray(y_score, dtype=float), 0, 1)
    idx = np.minimum((y_score * bins).astype(int), bins - 1)
    ece = 0.0
    for b in range(bins):
        m = idx == b
        if m.any():
            ece += m.mean() * abs(y_true[m].mean() - y_score[m].mean())
    return float(ece)


# ------------------------------------------------------------------------ PSI
def _psi_from_props(ref: np.ndarray, prod: np.ndarray) -> float:
    ref = np.clip(ref, EPS, None)
    prod = np.clip(prod, EPS, None)
    ref = ref / ref.sum()
    prod = prod / prod.sum()
    return float(np.sum((prod - ref) * np.log(prod / ref)))


def numeric_bin_edges(ref: np.ndarray, bins: int = N_BINS) -> np.ndarray:
    edges = np.unique(np.quantile(ref, np.linspace(0, 1, bins + 1)))
    if len(edges) < 2:
        edges = np.array([ref.min() - 0.5, ref.max() + 0.5])
    edges = edges.astype(float)
    edges[0], edges[-1] = -np.inf, np.inf
    return edges


def psi_numeric(ref: np.ndarray, prod: np.ndarray, bins: int = N_BINS) -> float:
    if len(ref) == 0 or len(prod) == 0:
        return 0.0
    edges = numeric_bin_edges(ref, bins)
    r = np.histogram(ref, bins=edges)[0].astype(float)
    p = np.histogram(prod, bins=edges)[0].astype(float)
    return _psi_from_props(r / r.sum(), p / p.sum())


def _cat_counts(ref: pd.Series, prod: pd.Series) -> tuple[list[str], np.ndarray, np.ndarray]:
    r = ref.astype(object).where(ref.notna(), NULL_LABEL).astype(str).value_counts()
    p = prod.astype(object).where(prod.notna(), NULL_LABEL).astype(str).value_counts()
    cats = sorted(set(r.index) | set(p.index))
    return cats, np.array([r.get(c, 0) for c in cats], float), np.array([p.get(c, 0) for c in cats], float)


def psi_categorical(ref: pd.Series, prod: pd.Series) -> float:
    cats, r, p = _cat_counts(ref, prod)
    if r.sum() == 0 or p.sum() == 0:
        return 0.0
    return _psi_from_props(r / r.sum(), p / p.sum())


# ---------------------------------------------------------------- feature kind
def infer_kind(series: pd.Series) -> str:
    if pd.api.types.is_bool_dtype(series):
        return "categorical"
    if pd.api.types.is_numeric_dtype(series):
        return "numeric" if series.nunique(dropna=True) > 12 else "categorical"
    return "categorical"


def _status(psi: float, null_delta: float, unseen: list[str], sla: SlaThresholds) -> Severity:
    if psi >= max(0.25, sla.max_psi * 1.25) or null_delta >= 0.05:
        return "critical"
    if psi >= 0.10 or null_delta >= 0.01 or unseen:
        return "warning"
    return "healthy"


def _safe(x: float, nd: int = 4) -> float:
    if x is None or (isinstance(x, float) and (math.isnan(x) or math.isinf(x))):
        return 0.0
    return round(float(x), nd)


# --------------------------------------------------------------- per feature
def analyze_numeric(name: str, ref: pd.Series, prod: pd.Series, sla: SlaThresholds) -> FeatureDrift:
    rn, pn = ref.notna().mean(), prod.notna().mean()
    r = ref.dropna().to_numpy(float)
    p = prod.dropna().to_numpy(float)
    psi = psi_numeric(r, p)
    if len(r) > 1 and len(p) > 1:
        ks = stats.ks_2samp(r, p)
        ks_stat, ks_p = float(ks.statistic), float(ks.pvalue)
        wd = float(stats.wasserstein_distance(r, p))
        scale = r.std() or 1.0
        mean_shift = (p.mean() - r.mean()) / scale
        std_shift = (p.std() / scale) - 1.0
    else:
        ks_stat, ks_p, wd, mean_shift, std_shift = 0.0, 1.0, 0.0, 0.0, 0.0
    null_ref, null_prod = 1 - rn, 1 - pn
    delta = null_prod - null_ref
    lo, hi = (min(r.min(), p.min()), max(r.max(), p.max())) if len(r) and len(p) else (0, 1)
    edges = np.linspace(lo, hi if hi > lo else lo + 1, N_BINS + 1)
    rh = np.histogram(r, bins=edges)[0] / max(len(r), 1)
    ph = np.histogram(p, bins=edges)[0] / max(len(p), 1)
    labels = [f"{edges[i]:.3g}–{edges[i+1]:.3g}" for i in range(N_BINS)]
    return FeatureDrift(
        feature=name, kind="numeric", psi=_safe(psi), test_name="KS", test_statistic=_safe(ks_stat),
        p_value=_safe(ks_p, 6), wasserstein=_safe(wd), mean_shift=_safe(mean_shift), std_shift=_safe(std_shift),
        null_rate_reference=_safe(null_ref), null_rate_production=_safe(null_prod), null_delta=_safe(delta),
        status=_status(psi, delta, [], sla),
        reference_hist=[_safe(x) for x in rh], production_hist=[_safe(x) for x in ph], hist_labels=labels,
    )


def analyze_categorical(name: str, ref: pd.Series, prod: pd.Series, sla: SlaThresholds) -> FeatureDrift:
    cats, r, p = _cat_counts(ref, prod)
    null_ref, null_prod = float(ref.isna().mean()), float(prod.isna().mean())
    psi = psi_categorical(ref, prod)
    keep = [i for i in range(len(cats)) if r[i] + p[i] > 0]
    if len(keep) >= 2 and r.sum() and p.sum():
        table = np.vstack([r[keep], p[keep]])
        chi2, pval, _, _ = stats.chi2_contingency(table)
    else:
        chi2, pval = 0.0, 1.0
    rp, pp = r / max(r.sum(), 1), p / max(p.sum(), 1)
    js = float(jensenshannon(rp, pp, base=2) ** 2) if r.sum() and p.sum() else 0.0
    unseen = sorted(c for i, c in enumerate(cats) if r[i] == 0 and p[i] > 0 and c != NULL_LABEL)
    delta = null_prod - null_ref
    # Show the most-drifted categories (NULL and unseen values always included), NULL first, rest alphabetical.
    must = [i for i, c in enumerate(cats) if c == NULL_LABEL or (r[i] == 0 and p[i] > 0)]
    by_shift = sorted(range(len(cats)), key=lambda i: -abs(rp[i] - pp[i]))
    top = list(dict.fromkeys(must + by_shift))[:8]
    top = sorted(top, key=lambda i: (cats[i] != NULL_LABEL, cats[i]))
    return FeatureDrift(
        feature=name, kind="categorical", psi=_safe(psi), test_name="Chi2", test_statistic=_safe(chi2),
        p_value=_safe(pval, 6), js_divergence=_safe(js),
        null_rate_reference=_safe(null_ref), null_rate_production=_safe(null_prod), null_delta=_safe(delta),
        unseen_categories=unseen[:10], status=_status(psi, delta, unseen, sla),
        reference_hist=[_safe(rp[i]) for i in top], production_hist=[_safe(pp[i]) for i in top],
        hist_labels=[cats[i] for i in top],
    )


_SEVERITY_RANK = {"critical": 0, "warning": 1, "healthy": 2}


def analyze_features(
    ref: pd.DataFrame, prod: pd.DataFrame, features: Optional[list[str]] = None, sla: Optional[SlaThresholds] = None
) -> list[FeatureDrift]:
    sla = sla or SlaThresholds()
    features = features or [c for c in ref.columns if c in prod.columns]
    out: list[FeatureDrift] = []
    for f in features:
        kind = infer_kind(ref[f]) if f in ref else "categorical"
        fn = analyze_numeric if kind == "numeric" else analyze_categorical
        out.append(fn(f, ref[f], prod[f], sla))
    out.sort(key=lambda d: (_SEVERITY_RANK[d.status], -d.psi, -d.null_delta))
    return out
