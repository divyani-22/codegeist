"""The Devpost text must not claim anything CLAIMS.md marks planned or unverified."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TEXT = (ROOT / "docs" / "SUBMISSION.md").read_text(encoding="utf-8")
LOW = TEXT.lower()


def test_quotes_benchmark_numbers_with_markers():
    for key in ("faults_detected", "faults_localized", "false_alarms"):
        assert f"<!--claim:{key}-->" in TEXT


def test_discloses_limits():
    for phrase in ("synthetic", "not verified inside a real jira", "outside atlassian"):
        assert phrase in LOW


def test_does_not_claim_planned_items_as_done():
    for phrase in ("watch the demo video", "available on the marketplace", "live replay at", "tested on a real jira site"):
        assert phrase not in LOW


def test_links_evidence_docs():
    for doc in ("JUDGES.md", "CLAIMS.md", "SKILL.md", "PRIVACY.md", "SECURITY.md"):
        assert doc in TEXT


def test_jira_surfaces_are_labelled_unconfirmed():
    assert "none yet confirmed on a live site" in LOW
