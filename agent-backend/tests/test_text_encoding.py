"""Windows defaults to cp1252, which silently corrupts the en dashes and quotes in our docs and made a test fail there.
Every text read in the tests must name its encoding."""
import re
from pathlib import Path

BAD = re.compile(r"\.read_text\(\s*\)")


def test_no_test_reads_text_without_an_encoding():
    offenders = [p.name for p in Path(__file__).parent.glob("test_*.py") if p.name != Path(__file__).name and BAD.search(p.read_text(encoding="utf-8"))]
    assert not offenders, f"add encoding='utf-8' to read_text() in: {offenders}"
