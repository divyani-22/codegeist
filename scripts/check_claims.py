"""Fails if a number quoted in JUDGES.md or docs/SUBMISSION.md differs from the committed benchmark results."""
import json
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
res = json.loads((root / "agent-backend/benchmarks/results.json").read_text(encoding="utf-8"))
expected = {
    "faults_detected": f"{res['faults']['detected']}/{res['faults']['n']}",
    "faults_localized": f"{res['faults']['localized']}/{res['faults']['n']}",
    "false_alarms": f"{res['controls']['false_alarms']}/{res['controls']['n']}",
}
real = json.loads((root / "agent-backend/benchmarks/real_results.json").read_text(encoding="utf-8"))
expected.update({
    "real_faults_detected": f"{real['faults']['detected']}/{real['faults']['n']}",
    "real_faults_localized": f"{real['faults']['localized']}/{real['faults']['n']}",
    "real_false_alarms": f"{real['controls']['false_alarms']}/{real['controls']['n']}",
})
bad = []
for doc in ("JUDGES.md", "docs/SUBMISSION.md"):
    found = dict(re.findall(r"<!--claim:(\w+)-->(.*?)<!--/claim-->", (root / doc).read_text(encoding="utf-8")))
    bad += [f"{k}: {doc} says {found.get(k)!r}, results.json says {v!r}" for k, v in expected.items()
            if (doc == "JUDGES.md" or k in found or not k.startswith("real_")) and found.get(k) != v]
if bad:
    print("\n".join(bad))
    sys.exit(1)
print("claims match benchmark results:", expected)
