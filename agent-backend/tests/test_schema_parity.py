"""Fails if forge-app/src/types/diagnostics.ts drifts from the Pydantic report schemas."""
import re
from pathlib import Path

from app.ml import schemas

TS = Path(__file__).resolve().parents[2] / "forge-app/src/types/diagnostics.ts"
MODELS = ["SlaThresholds", "PerformanceMetrics", "FeatureDrift", "SliceFailure", "PillarScore",
          "HealthBreakdown", "SlaCheck", "RemediationOption", "TimelinePoint", "Timeline", "Receipt", "Confidence", "DiagnosticReport"]


def ts_fields(name: str) -> dict[str, str]:
    body = re.search(rf"export interface {name} \{{(.*?)\n\}}", TS.read_text(encoding="utf-8"), re.S).group(1)
    return {m.group(1): m.group(2) for m in re.finditer(r"^\s{2}(\w+): ([^;]+);", body, re.M)}


def test_every_model_has_identical_field_names():
    for name in MODELS:
        py = set(getattr(schemas, name).model_fields)
        assert set(ts_fields(name)) == py, f"{name}: TS {sorted(set(ts_fields(name)) ^ py)} differ"


def test_nullable_fields_agree():
    for name in MODELS:
        model = getattr(schemas, name)
        for field, info in model.model_fields.items():
            py_optional = type(None) in getattr(info.annotation, "__args__", ())
            assert py_optional == ("null" in ts_fields(name)[field]), f"{name}.{field} nullability differs"
