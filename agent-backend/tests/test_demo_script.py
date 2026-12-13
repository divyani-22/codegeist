"""The demo script must fit the 5-minute limit and never promise something CLAIMS.md leaves unverified as proven."""
import re
from pathlib import Path

TEXT = (Path(__file__).resolve().parents[2] / "docs" / "DEMO_SCRIPT.md").read_text(encoding="utf-8")


def _secs(t):
    m, s = t.split(":")
    return int(m) * 60 + int(s)


def test_beats_are_contiguous_and_under_five_minutes():
    rows = re.findall(r"^\|\s*(\d+:\d{2})\s*[–-]\s*(\d+:\d{2})\s*\|", TEXT, re.M)
    assert len(rows) >= 7
    prev_end = 0
    for a, b in rows:
        assert _secs(a) == prev_end, f"gap before {a}"
        assert _secs(b) > _secs(a)
        prev_end = _secs(b)
    assert prev_end <= 290  # leaves headroom under Devpost's 5:00


def test_has_fallback_and_honesty_notes():
    low = TEXT.lower()
    for phrase in ("pre-flight", "if the live site fails", "do not claim", "synthetic"):
        assert phrase in low
