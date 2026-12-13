"""Marketplace kit: terms page, listing copy and screenshots exist and make no claim that is not true yet."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
COPY = (ROOT / "docs" / "MARKETPLACE_LISTING.md").read_text(encoding="utf-8")
TERMS = (ROOT / "TERMS.md").read_text(encoding="utf-8")


def test_terms_cover_the_essentials():
    low = TERMS.lower()
    for phrase in ("as is", "acceptable use", "privacy.md", "contact", "outside atlassian"):
        assert phrase in low


def test_listing_copy_fits_and_is_honest():
    low = COPY.lower()
    tagline = next(l for l in COPY.splitlines() if l.startswith("**Tagline:**")).split("**Tagline:**")[1].strip()
    assert 10 <= len(tagline) <= 100
    for phrase in ("backend we host", "privacy.md", "terms.md"):
        assert phrase in low
    for banned in ("cloud fortified", "soc 2", "iso 27001", "guaranteed", "100% accurate", "certified"):
        assert banned not in low


def test_screenshots_are_present_and_named_in_the_copy():
    shots = sorted((ROOT / "docs" / "marketplace").glob("*.png"))
    assert len(shots) >= 4
    for s in shots:
        assert s.stat().st_size > 10_000, s.name
        assert s.name in COPY
