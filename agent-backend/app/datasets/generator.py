"""Reproducible synthetic-data helpers (seeded numpy Generators)."""
from __future__ import annotations

import numpy as np
import pandas as pd


def choice(rng: np.random.Generator, values: list[str], probs: list[float], n: int) -> np.ndarray:
    p = np.asarray(probs, float)
    return rng.choice(np.asarray(values, dtype=object), size=n, p=p / p.sum())


def labels(rng: np.random.Generator, n: int, rate: float) -> np.ndarray:
    return (rng.random(n) < rate).astype(int)


def scores(
    rng: np.random.Generator, y: np.ndarray, pos=(0.80, 0.14), neg=(0.20, 0.13),
    pos_override: dict | None = None, neg_override: dict | None = None, mask: np.ndarray | None = None,
) -> np.ndarray:
    """Model confidence: class-conditional normals; `mask` rows use the overridden (degraded) parameters."""
    s = np.where(y == 1, rng.normal(pos[0], pos[1], len(y)), rng.normal(neg[0], neg[1], len(y)))
    if mask is not None and mask.any():
        pm, ps = (pos_override or {}).get("mu", pos[0]), (pos_override or {}).get("sd", pos[1])
        nm, ns = (neg_override or {}).get("mu", neg[0]), (neg_override or {}).get("sd", neg[1])
        deg = np.where(y == 1, rng.normal(pm, ps, len(y)), rng.normal(nm, ns, len(y)))
        s = np.where(mask, deg, s)
    return np.clip(s, 0.0, 1.0)


def finalize(df: pd.DataFrame, y: np.ndarray, score: np.ndarray, threshold: float = 0.5) -> pd.DataFrame:
    df = df.copy()
    df["y_true"] = y
    df["y_score"] = np.round(score, 4)
    df["y_pred"] = (score >= threshold).astype(int)
    return df


def with_timestamps(
    df: pd.DataFrame, seed: int, start: str, days: int, late_mask: np.ndarray | None = None, late_from: int = 0,
) -> pd.DataFrame:
    """Adds a UTC `timestamp` column from its own RNG (existing columns and metrics are untouched).

    Rows in `late_mask` only occur from day `late_from` onward, i.e. the defect did not exist before its release;
    all other rows are spread uniformly over `days`. Synthetic demo data, labelled as such in the scenario docs.
    """
    rng = np.random.default_rng(seed)
    n = len(df)
    day = rng.integers(0, days, n)
    if late_mask is not None and late_mask.any():
        day = np.where(late_mask, rng.integers(late_from, days, n), day)
    sec = rng.integers(0, 86400, n)
    ts = pd.Timestamp(start, tz="UTC") + pd.to_timedelta(day, unit="D") + pd.to_timedelta(sec, unit="s")
    out = df.copy()
    out["timestamp"] = ts.strftime("%Y-%m-%dT%H:%M:%SZ")
    return out
