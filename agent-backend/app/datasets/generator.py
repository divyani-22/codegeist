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
