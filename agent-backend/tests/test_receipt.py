"""Evidence receipt: a content-addressed fingerprint of inputs + results that can be replayed and verified."""
import pandas as pd
import pytest

from app.datasets.scenarios import SCENARIOS, load_scenario_data
from app.ml.pipeline import run_diagnostics
from app.ml.receipt import build_receipt, dataset_fingerprint, verify_receipt


@pytest.fixture(scope="module")
def fraud():
    sc = SCENARIOS["fraudshield"] if "fraudshield" in SCENARIOS else next(iter(SCENARIOS.values()))
    ref, prod = load_scenario_data(sc.id)
    rep = run_diagnostics(ref, prod, sc.model_name, sc.model_version, sc.sla)
    return sc, ref, prod, rep


def test_dataset_fingerprint_is_stable_and_order_of_columns_independent(fraud):
    _, ref, _, _ = fraud
    assert dataset_fingerprint(ref) == dataset_fingerprint(ref.copy())
    assert dataset_fingerprint(ref) == dataset_fingerprint(ref[sorted(ref.columns)])


def test_dataset_fingerprint_changes_when_one_cell_changes(fraud):
    _, ref, _, _ = fraud
    edited = ref.copy()
    edited.loc[edited.index[0], "y_pred"] = 1 - int(edited.loc[edited.index[0], "y_pred"])
    assert dataset_fingerprint(edited) != dataset_fingerprint(ref)


def test_receipt_replays_and_verifies(fraud):
    sc, ref, prod, rep = fraud
    receipt = build_receipt(ref, prod, rep, sc.sla)
    out = verify_receipt(ref, prod, receipt, sc.model_name, sc.model_version, sc.sla)
    assert out.valid and out.reasons == []


def test_receipt_is_deterministic_across_reruns(fraud):
    sc, ref, prod, rep = fraud
    rep2 = run_diagnostics(ref, prod, sc.model_name, sc.model_version, sc.sla)
    assert build_receipt(ref, prod, rep, sc.sla)["receipt_sha256"] == build_receipt(ref, prod, rep2, sc.sla)["receipt_sha256"]


def test_verify_fails_when_production_data_is_edited(fraud):
    sc, ref, prod, rep = fraud
    receipt = build_receipt(ref, prod, rep, sc.sla)
    edited = prod.copy()
    edited.loc[edited.index[:50], "y_pred"] = 1 - edited.loc[edited.index[:50], "y_pred"]
    out = verify_receipt(ref, edited, receipt, sc.model_name, sc.model_version, sc.sla)
    assert not out.valid
    assert any("production" in r for r in out.reasons)


def test_verify_fails_when_the_receipt_itself_is_edited(fraud):
    sc, ref, prod, rep = fraud
    receipt = build_receipt(ref, prod, rep, sc.sla)
    receipt["result_sha256"] = "0" * 64
    out = verify_receipt(ref, prod, receipt, sc.model_name, sc.model_version, sc.sla)
    assert not out.valid
    assert any("receipt" in r for r in out.reasons)


def test_verify_fails_when_thresholds_change(fraud):
    sc, ref, prod, rep = fraud
    receipt = build_receipt(ref, prod, rep, sc.sla)
    other = sc.sla.model_copy(update={"min_precision": 0.5})
    out = verify_receipt(ref, prod, receipt, sc.model_name, sc.model_version, other)
    assert not out.valid
    assert any("threshold" in r for r in out.reasons)


def test_receipt_excludes_volatile_fields(fraud):
    _, ref, prod, rep = fraud
    text = str(build_receipt(ref, prod, rep, fraud[0].sla))
    assert rep.report_id not in text and rep.generated_at not in text


def test_pipeline_attaches_a_verifiable_receipt(fraud):
    sc, ref, prod, rep = fraud
    assert rep.receipt is not None
    r = rep.receipt.model_dump()
    assert verify_receipt(ref, prod, r, sc.model_name, sc.model_version, sc.sla).valid
    assert r["receipt_sha256"] == build_receipt(ref, prod, rep, sc.sla)["receipt_sha256"]


def test_cli_verifies_and_rejects(tmp_path, fraud, capsys):
    import json

    from app.ml.verify import main

    sc, ref0, prod0, _ = fraud
    # A receipt is computed on the data as pandas loads it from the uploaded CSV (the real upload flow), so the CLI
    # sees byte-identical inputs. Dtype quirks of an in-memory frame (e.g. "02108" strings) are out of scope here.
    ref0.to_csv(tmp_path / "ref.csv", index=False)
    prod0.to_csv(tmp_path / "prod.csv", index=False)
    ref, prod = pd.read_csv(tmp_path / "ref.csv"), pd.read_csv(tmp_path / "prod.csv")
    rep = run_diagnostics(ref, prod, sc.model_name, sc.model_version, sc.sla)
    (tmp_path / "r.json").write_text(json.dumps(rep.receipt.model_dump()))
    args = ["--ref", str(tmp_path / "ref.csv"), "--prod", str(tmp_path / "prod.csv"), "--receipt", str(tmp_path / "r.json"),
            "--name", sc.model_name, "--version", sc.model_version]
    assert main(args) == 0
    assert "VERIFIED" in capsys.readouterr().out
    bad = pd.read_csv(tmp_path / "prod.csv")
    bad.loc[0, "y_pred"] = 1 - bad.loc[0, "y_pred"]
    bad.to_csv(tmp_path / "prod.csv", index=False)
    assert main(args) == 1
    assert "NOT VERIFIED" in capsys.readouterr().out
