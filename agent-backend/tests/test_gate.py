"""CI gate: `python -m app.ml.gate` exits 0 to ship, 1 to block, 2 on bad input, and can emit a receipt."""
import json

import pytest

from app.datasets.scenarios import SCENARIOS, load_scenario_data
from app.ml.gate import main


def _write(tmp_path, scenario):
    ref, prod = load_scenario_data(scenario)
    ref.to_csv(tmp_path / "ref.csv", index=False)
    prod.to_csv(tmp_path / "prod.csv", index=False)
    return ["--ref", str(tmp_path / "ref.csv"), "--prod", str(tmp_path / "prod.csv"), "--name", "M", "--version", "1"]


def _scenarios():
    return list(SCENARIOS)


def test_degraded_model_is_blocked(tmp_path, capsys):
    ids = _scenarios()
    code = main(_write(tmp_path, ids[0]) + ["--min-precision", "0.90"])
    out = capsys.readouterr().out
    assert code == 1 and "BLOCK" in out


def test_healthy_model_ships(tmp_path, capsys):
    sla = SCENARIOS["creditrank"].sla  # the Model Card's own limits, not the CLI defaults
    code = main(_write(tmp_path, "creditrank") + ["--min-precision", str(sla.min_precision), "--max-psi", str(sla.max_psi),
                                                   "--max-null-rate", str(sla.max_null_rate)])
    assert code == 0 and "SHIP" in capsys.readouterr().out


def test_missing_file_is_exit_2(tmp_path, capsys):
    assert main(["--ref", str(tmp_path / "nope.csv"), "--prod", str(tmp_path / "nope2.csv"), "--name", "M", "--version", "1"]) == 2
    assert "error" in capsys.readouterr().err.lower()


def test_missing_required_columns_is_exit_2(tmp_path, capsys):
    (tmp_path / "a.csv").write_text("x\n1\n")
    assert main(["--ref", str(tmp_path / "a.csv"), "--prod", str(tmp_path / "a.csv"), "--name", "M", "--version", "1"]) == 2


def test_json_summary_and_receipt_files(tmp_path):
    args = _write(tmp_path, _scenarios()[0])
    main(args + ["--json-out", str(tmp_path / "g.json"), "--receipt-out", str(tmp_path / "r.json"), "--summary-md", str(tmp_path / "s.md")])
    g = json.loads((tmp_path / "g.json").read_text(encoding="utf-8"))
    assert g["decision"] in {"ship", "block"} and "severity" in g and g["receipt_sha256"]
    r = json.loads((tmp_path / "r.json").read_text(encoding="utf-8"))
    assert r["receipt_sha256"] == g["receipt_sha256"]
    assert "ModelAudit" in (tmp_path / "s.md").read_text(encoding="utf-8")


def test_fail_on_critical_lets_warnings_through(tmp_path):
    ids = _scenarios()
    # Same degraded data, thresholds so lax that nothing breaches: never worse than a warning.
    code = main(_write(tmp_path, ids[0]) + ["--min-precision", "0.0", "--max-psi", "9", "--max-null-rate", "1", "--fail-on", "critical"])
    assert code == 0


def test_generated_receipt_verifies_with_the_verify_cli(tmp_path):
    from app.ml.verify import main as verify
    args = _write(tmp_path, _scenarios()[0])
    main(args + ["--receipt-out", str(tmp_path / "r.json")])
    assert verify(args + ["--receipt", str(tmp_path / "r.json")]) == 0


def test_na_region_does_not_cause_a_false_null_breach(tmp_path):
    """Regression: pandas read the category 'NA' as missing, so a healthy model was blocked on a phantom 40% null rate."""
    sla = SCENARIOS["creditrank"].sla
    code = main(_write(tmp_path, "creditrank") + ["--min-precision", str(sla.min_precision), "--max-psi", str(sla.max_psi),
                                                   "--max-null-rate", str(sla.max_null_rate), "--json-out", str(tmp_path / "g.json")])
    assert code == 0 and json.loads((tmp_path / "g.json").read_text(encoding="utf-8"))["sla_breaches"] == 0
