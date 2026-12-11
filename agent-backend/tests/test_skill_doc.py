"""SKILL.md must describe exactly the MCP tools the manifest exposes."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def manifest_tools():
    m = (ROOT / "forge-app/manifest.yml").read_text(encoding="utf-8")
    block = re.search(r"rovo:mcp:\s*\n(.*?)(?:\n\s*\n|\Z)", m, re.S).group(1)
    return set(re.findall(r"^\s+- ([a-z0-9-]+)\s*$", block.split("tools:")[1], re.M))


def test_skill_md_lists_exactly_the_manifest_tools():
    skill = (ROOT / "SKILL.md").read_text(encoding="utf-8")
    documented = set(re.findall(r"^### `([a-z0-9-]+)`", skill, re.M))
    assert manifest_tools() == documented


def test_skill_md_states_read_only_and_does_not_claim_a_transcript():
    skill = (ROOT / "SKILL.md").read_text(encoding="utf-8").lower()
    assert "read-only" in skill
    assert "no recorded transcript" in skill
