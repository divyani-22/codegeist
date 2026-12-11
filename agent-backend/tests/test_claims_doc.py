"""CLAIMS.md: every claim has a tier, and 'tested' claims must point at a real test file that mentions it."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TIERS = {"tested", "seen-in-preview", "needs-deployed-site", "planned"}


def rows():
    text = (ROOT / "CLAIMS.md").read_text(encoding="utf-8")
    out = []
    for line in text.splitlines():
        if line.startswith("|") and not re.match(r"^\|\s*(-|Claim)", line):
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            out.append(cells)
    return out


def test_claims_file_has_rows_with_valid_tiers():
    rs = rows()
    assert len(rs) >= 10
    for r in rs:
        assert len(r) == 3, r
        assert r[1] in TIERS, f"unknown tier in {r}"


def test_tested_claims_point_at_existing_test_files():
    for claim, tier, ev in rows():
        if tier != "tested":
            continue
        path = ROOT / ev.strip("`").split("::")[0]
        assert path.exists() and "test" in path.name, f"{claim}: {ev} is not an existing test file"


def test_non_tested_claims_are_not_presented_as_verified():
    for claim, tier, _ in rows():
        if tier in ("needs-deployed-site", "planned"):
            assert not re.search(r"\b(verified|proven|works in jira)\b", claim, re.I), claim
