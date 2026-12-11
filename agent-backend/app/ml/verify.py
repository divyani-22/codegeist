"""Replay-to-verify CLI.

    python -m app.ml.verify --ref reference.csv --prod production.csv --receipt receipt.json --name FraudShield --version v2.4

Exit code 0 = receipt verified (same inputs, same thresholds, same result on replay), 1 = not verified.
"""
from __future__ import annotations

import argparse
import json
import sys
from typing import Optional

import pandas as pd

from .csvio import read_csv_path
from .receipt import verify_receipt
from .schemas import SlaThresholds


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="Verify a ModelAudit evidence receipt by replaying the analysis.")
    ap.add_argument("--ref", required=True)
    ap.add_argument("--prod", required=True)
    ap.add_argument("--receipt", required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--version", required=True)
    a = ap.parse_args(argv)
    receipt = json.load(open(a.receipt, encoding="utf-8"))
    sla = SlaThresholds(**receipt.get("thresholds", {}))
    out = verify_receipt(read_csv_path(a.ref), read_csv_path(a.prod), receipt, a.name, a.version, sla)
    if out.valid:
        print(f"VERIFIED  receipt {receipt['receipt_sha256'][:12]}… replays to the same result")
        return 0
    print("NOT VERIFIED")
    for r in out.reasons:
        print(f"  - {r}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
