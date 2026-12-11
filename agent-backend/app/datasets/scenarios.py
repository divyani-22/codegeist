"""Three seeded demo scenarios with real (synthetic) reference vs. production DataFrames."""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Callable, Optional

import numpy as np
import pandas as pd

from ..ml.schemas import SlaThresholds
from .generator import choice, finalize, labels, scores, with_timestamps

SEED = 42
REF_START, PROD_START, DAYS = "2026-11-09", "2026-11-23", 14  # reference window, then production window


@dataclass
class Scenario:
    id: str
    model_name: str
    model_version: str
    keywords: list[str]
    description: str
    sla: SlaThresholds
    features: list[str]
    slice_columns: list[str]
    build: Callable[[], tuple[pd.DataFrame, pd.DataFrame]]
    meta: dict = field(default_factory=dict)


# ------------------------------------------------------------------ FraudShield
def _fraud(production: bool, n: int, seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    os_p = [0.30, 0.17, 0.15, 0.20, 0.18] if not production else [0.28, 0.11, 0.30, 0.14, 0.17]
    os_v = choice(rng, ["iOS 17", "iOS 16", "Android 14", "Android 13", "Web"], os_p, n)
    zips = [f"{z}" for z in ("94103", "10001", "60601", "73301", "98101", "30301", "02108", "80202", "33101", "85001", "19103", "55401")]
    zip_code = choice(rng, zips, [1] * 12, n).astype(object)
    bug = np.zeros(n, bool)
    if production:
        bug = (os_v == "Android 14") & (rng.random(n) < 0.47)
        zip_code[bug] = None
    else:
        zip_code[rng.random(n) < 0.003] = None
    amount = rng.lognormal(4.0 + (0.04 if production else 0.0), 1.0, n)
    df = pd.DataFrame({
        "amount": np.round(amount, 2),
        "account_age_days": np.round(rng.gamma(2.2, 260, n)).astype(int),
        "txn_velocity_1h": rng.poisson(1.6, n),
        "device_risk": np.round(rng.normal(0.0, 1.0, n), 3),
        "zip_code": zip_code,
        "os_version": os_v,
        "region": choice(rng, ["NA", "EMEA", "APAC", "LATAM"], [0.42, 0.28, 0.20, 0.10], n),
        "payment_channel": choice(rng, ["card", "wallet", "bank_transfer"], [0.62, 0.28, 0.10], n),
        "user_tier": choice(rng, ["standard", "premium", "business"], [0.70, 0.22, 0.08], n),
    })
    y = labels(rng, n, 0.12)
    s = scores(rng, y, pos=(0.80, 0.14), neg=(0.20, 0.13),
               pos_override={"mu": 0.72, "sd": 0.18}, neg_override={"mu": 0.272, "sd": 0.18}, mask=bug)
    # v2.4 shipped on day 7 of the 14-day production window: the zip_code defect cannot predate it.
    return with_timestamps(finalize(df, y, s), seed + 7, REF_START if not production else PROD_START, DAYS, bug, 7)


# ------------------------------------------------------------------- ChurnGuard
def _churn(production: bool, n: int, seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    region = choice(rng, ["NA", "EMEA", "APAC", "LATAM"], [0.35, 0.30, 0.20, 0.15] if not production else [0.30, 0.26, 0.31, 0.13], n)
    apac = region == "APAC"
    price = rng.lognormal(3.4, 0.45, n)
    shifted = production & apac
    price = np.where(shifted, price * 1.8, price)
    df = pd.DataFrame({
        "monthly_price": np.round(price, 2),
        "tenure_months": np.round(rng.gamma(2.0, 11, n)).astype(int),
        "support_tickets_90d": rng.poisson(1.1, n),
        "usage_hours": np.round(rng.gamma(3.0, 6.0, n), 1),
        "region": region,
        "plan": choice(rng, ["basic", "pro", "enterprise"], [0.50, 0.38, 0.12], n),
        "acquisition_channel": choice(rng, ["organic", "paid", "partner", "referral"], [0.38, 0.30, 0.20, 0.12], n),
        "billing_cycle": choice(rng, ["monthly", "annual"], [0.68, 0.32], n),
    })
    y = labels(rng, n, 0.18)
    s = scores(rng, y, pos=(0.76, 0.15), neg=(0.24, 0.14),
               pos_override={"mu": 0.70, "sd": 0.19}, neg_override={"mu": 0.31, "sd": 0.17}, mask=shifted)
    # The APAC price change went live on day 6.
    return with_timestamps(finalize(df, y, s), seed + 7, REF_START if not production else PROD_START, DAYS, shifted, 6)


# ------------------------------------------------------------------- CreditRank
def _credit(production: bool, n: int, seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    df = pd.DataFrame({
        "income_k": np.round(rng.lognormal(4.1, 0.5, n), 1),
        "debt_to_income": np.round(rng.beta(2.5, 6, n), 3),
        "credit_history_years": np.round(rng.gamma(3.0, 3.0, n), 1),
        "open_accounts": rng.poisson(5.2, n),
        "region": choice(rng, ["NA", "EMEA", "APAC", "LATAM"], [0.40, 0.30, 0.20, 0.10], n),
        "employment": choice(rng, ["salaried", "self_employed", "contract", "retired"], [0.58, 0.18, 0.14, 0.10], n),
        "channel": choice(rng, ["branch", "online", "broker"], [0.25, 0.55, 0.20], n),
    })
    y = labels(rng, n, 0.15)
    s = scores(rng, y, pos=(0.79, 0.14), neg=(0.21, 0.13))
    return with_timestamps(finalize(df, y, s), seed + 7, REF_START if not production else PROD_START, DAYS)


def _pair(fn: Callable[[bool, int, int], pd.DataFrame], n_ref: int, n_prod: int, seed: int):
    return lambda: (fn(False, n_ref, seed), fn(True, n_prod, seed + 1))


SCENARIOS: dict[str, Scenario] = {
    "fraudshield": Scenario(
        id="fraudshield", model_name="FraudShield", model_version="v2.4",
        keywords=["fraudshield", "fraud shield", "fraud detection"],
        description="Real-time transaction classifier. Android 14 clients stopped sending zip_code after the v2.4 release.",
        sla=SlaThresholds(min_precision=0.90, max_psi=0.20, max_null_rate=0.02, owner="Fraud ML Team", previous_stable_version="v2.3.1"),
        features=["amount", "account_age_days", "txn_velocity_1h", "device_risk", "zip_code", "os_version", "region", "payment_channel", "user_tier"],
        slice_columns=["os_version", "region", "payment_channel", "user_tier"],
        build=_pair(_fraud, 20000, 12000, SEED),
    ),
    "churnguard": Scenario(
        id="churnguard", model_name="ChurnGuard", model_version="v1.8",
        keywords=["churnguard", "churn guard", "churn"],
        description="Churn propensity model. APAC pricing tiers shifted upward, moving monthly_price outside the training range.",
        sla=SlaThresholds(min_precision=0.80, max_psi=0.20, max_null_rate=0.02, owner="Growth Analytics", previous_stable_version="v1.7.2"),
        features=["monthly_price", "tenure_months", "support_tickets_90d", "usage_hours", "region", "plan", "acquisition_channel", "billing_cycle"],
        slice_columns=["region", "plan", "acquisition_channel", "billing_cycle"],
        build=_pair(_churn, 20000, 10000, SEED + 100),
    ),
    "creditrank": Scenario(
        id="creditrank", model_name="CreditRank", model_version="v3.1",
        keywords=["creditrank", "credit rank", "credit scoring"],
        description="Credit ranking model. Weekly verification — no degradation present.",
        sla=SlaThresholds(min_precision=0.85, max_psi=0.20, max_null_rate=0.02, owner="Risk Modeling", previous_stable_version="v3.0.4"),
        features=["income_k", "debt_to_income", "credit_history_years", "open_accounts", "region", "employment", "channel"],
        slice_columns=["region", "employment", "channel"],
        build=_pair(_credit, 20000, 10000, SEED + 200),
    ),
}


@lru_cache(maxsize=8)
def load_scenario_data(scenario_id: str) -> tuple[pd.DataFrame, pd.DataFrame]:
    ref, prod = SCENARIOS[scenario_id].build()
    return ref, prod


def find_scenario(text: str) -> Optional[Scenario]:
    t = (text or "").lower()
    for sc in SCENARIOS.values():
        if any(k in t for k in sc.keywords):
            return sc
    return None


def find_version(text: str, default: str) -> str:
    m = re.search(r"\bv\d+(?:\.\d+){1,2}\b", text or "", re.I)
    return m.group(0) if m else default
