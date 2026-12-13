"""Per-bucket (day or hour) production metrics for the timeline chart.

Only computed when the production data carries a real time column; nothing is inferred or invented.
"""
from __future__ import annotations

import math
from typing import Optional

import numpy as np
import pandas as pd

from .schemas import SliceFailure, Timeline, TimelinePoint

TIME_COLUMNS = ("timestamp", "event_time")
MIN_BUCKET_N = 30          # below this, precision/error rates are too noisy to plot
MIN_PRED_POS = 10          # precision from fewer predicted positives than this is not plotted
MAX_BUCKETS = 60
ONSET_SIGMAS = 3.0


def find_time_column(df: pd.DataFrame) -> Optional[str]:
    return next((c for c in TIME_COLUMNS if c in df.columns), None)


def _cohort_mask(df: pd.DataFrame, predicates: list[str]) -> Optional[pd.Series]:
    mask = pd.Series(True, index=df.index)
    for p in predicates:
        col, _, val = p.partition(" = ")
        if col not in df.columns:
            return None
        series = df[col]
        mask &= series.isna() if val == "NULL" else (series.astype(str) == val) & series.notna()
    return mask


def build_timeline(
    prod: pd.DataFrame, ref_error_rate: float, ref_precision: float, min_precision: float,
    top_slice: Optional[SliceFailure], target: str = "y_true", pred: str = "y_pred",
) -> Optional[Timeline]:
    col = find_time_column(prod)
    if col is None:
        return None
    ts = pd.to_datetime(prod[col], errors="coerce", utc=True)
    ok = ts.notna()
    if ok.mean() < 0.5 or ok.sum() < 2 * MIN_BUCKET_N:
        return None
    df = prod.loc[ok].copy()
    ts = ts[ok]
    span = ts.max() - ts.min()
    freq, gran = ("D", "day") if span >= pd.Timedelta(days=3) else ("h", "hour")
    df["_b"] = ts.dt.floor(freq)
    if df["_b"].nunique() < 2:
        return None

    cohort = _cohort_mask(df, top_slice.predicates) if top_slice else None
    full = pd.date_range(df["_b"].min(), df["_b"].max(), freq=freq)[-MAX_BUCKETS:]
    base = float(ref_error_rate)
    points: list[TimelinePoint] = []
    flagged: list[bool] = []
    groups = {k: g for k, g in df.groupby("_b")}
    for b in full:
        g = groups.get(b)
        label = b.strftime("%b %d") if gran == "day" else b.strftime("%H:00")
        if g is None or len(g) == 0:
            points.append(TimelinePoint(bucket=b.isoformat(), label=label, n=0, error_rate=0.0, low_n=True))
            flagged.append(False)
            continue
        yt, yp = g[target].to_numpy(dtype=int), g[pred].to_numpy(dtype=int)
        n = int(len(g))
        tp = int(((yt == 1) & (yp == 1)).sum())
        fp = int(((yt == 0) & (yp == 1)).sum())
        fn = int(((yt == 1) & (yp == 0)).sum())
        err = float((yt != yp).mean())
        low = n < MIN_BUCKET_N
        pp = tp + fp
        c_share = c_err = None
        if cohort is not None:
            cm = cohort.loc[g.index]
            c_share = round(float(cm.mean()) * 100, 2)
            if int(cm.sum()) >= 10:
                c_err = round(float((yt[cm.to_numpy()] != yp[cm.to_numpy()]).mean()), 4)
        points.append(TimelinePoint(
            bucket=b.isoformat(), label=label, n=n,
            precision=None if low or pp < MIN_PRED_POS else round(tp / pp, 4),
            predicted_positives=pp,
            recall=None if low or (tp + fn) < MIN_PRED_POS else round(tp / (tp + fn), 4),
            error_rate=round(err, 4), cohort_traffic_pct=c_share, cohort_error_rate=c_err, low_n=low,
        ))
        se = math.sqrt(max(base * (1 - base), 1e-9) / n)
        flagged.append((not low) and err > base + ONSET_SIGMAS * se)

    onset = None
    seq = [i for i, p in enumerate(points) if p.n > 0]
    for a, b2 in zip(seq, seq[1:]):
        if flagged[a] and flagged[b2]:
            onset = points[a].bucket
            break
    return Timeline(
        granularity=gran, time_column=col, points=points, reference_precision=round(ref_precision, 4),
        reference_error_rate=round(base, 4), min_precision=min_precision,
        cohort=top_slice.description if top_slice else None, onset=onset,
    )
