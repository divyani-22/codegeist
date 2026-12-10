"""Writes the three scenario reports as JSON for the Custom UI's offline preview mode."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.datasets.scenarios import SCENARIOS, load_scenario_data  # noqa: E402
from app.ml.pipeline import run_diagnostics  # noqa: E402

out = {}
for sid, sc in SCENARIOS.items():
    ref, prod = load_scenario_data(sid)
    rep = run_diagnostics(ref, prod, sc.model_name, sc.model_version, sc.sla, sc.features, sc.slice_columns, sid)
    out[sid] = rep.model_dump()
dest = Path(__file__).resolve().parents[2] / "forge-app/static/ui/src/api/fixtures/reports.json"
dest.write_text(json.dumps(out, separators=(",", ":")))
print(f"wrote {dest} ({dest.stat().st_size // 1024} KB)")
