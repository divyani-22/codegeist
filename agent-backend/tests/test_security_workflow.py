"""The security workflow must parse, scan both languages, and make the clean Python audit blocking."""
from pathlib import Path

import yaml

WF = Path(__file__).resolve().parents[2] / ".github/workflows/security.yml"


def _load():
    d = yaml.safe_load(WF.read_text(encoding="utf-8"))
    d["on"] = d.get(True, d.get("on"))  # PyYAML parses a bare `on` key as boolean True
    return d


def test_workflow_parses_and_runs_on_push_pull_request_and_schedule():
    on = _load()["on"]
    assert {"push", "pull_request", "schedule"} <= set(on)


def test_codeql_covers_python_and_javascript_typescript():
    job = _load()["jobs"]["codeql"]
    langs = job["strategy"]["matrix"]["language"]
    assert set(langs) == {"python", "javascript-typescript"}
    assert job["permissions"]["security-events"] == "write"


def test_python_audit_blocks_but_npm_audit_is_report_only():
    jobs = _load()["jobs"]
    py = [s for s in jobs["dependency-audit"]["steps"] if "pip-audit" in str(s.get("run", ""))]
    npm = [s for s in jobs["dependency-audit"]["steps"] if "npm audit" in str(s.get("run", ""))]
    assert py and not any(s.get("continue-on-error") for s in py)
    assert npm and all(s.get("continue-on-error") for s in npm)


def test_ci_runs_the_a11y_scan():
    from pathlib import Path
    ci = (Path(__file__).resolve().parents[2] / ".github/workflows/ci.yml").read_text(encoding="utf-8")
    assert "npm run a11y" in ci and "playwright install" in ci
