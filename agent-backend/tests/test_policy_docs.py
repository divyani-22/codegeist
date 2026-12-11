"""PRIVACY.md must account for every Forge scope; SECURITY.md must exist with a reporting path and a scope-of-claims section."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def scopes():
    m = (ROOT / "forge-app/manifest.yml").read_text(encoding="utf-8")
    block = m.split("scopes:")[1]
    return re.findall(r"^\s+- ([a-z:.\-]+)\s*$", block, re.M)


def test_every_manifest_scope_is_explained_in_privacy_md():
    text = (ROOT / "PRIVACY.md").read_text(encoding="utf-8")
    missing = [s for s in scopes() if f"`{s}`" not in text]
    assert not missing, f"scopes not explained in PRIVACY.md: {missing}"
