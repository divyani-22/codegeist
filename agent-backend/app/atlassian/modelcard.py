"""Parse a Confluence Model Card (storage-format HTML) into SLA thresholds."""
from __future__ import annotations

import re
from html import unescape
from html.parser import HTMLParser
from typing import Optional

from ..ml.schemas import SlaThresholds


class _Rows(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.rows: list[list[str]] = []
        self._row: Optional[list[str]] = None
        self._cell: Optional[list[str]] = None

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self._row = []
        elif tag in ("td", "th") and self._row is not None:
            self._cell = []

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self._cell is not None and self._row is not None:
            self._row.append(re.sub(r"\s+", " ", unescape("".join(self._cell))).strip())
            self._cell = None
        elif tag == "tr" and self._row is not None:
            if self._row:
                self.rows.append(self._row)
            self._row = None

    def handle_data(self, data):
        if self._cell is not None:
            self._cell.append(data)


def _num(text: str) -> Optional[float]:
    m = re.search(r"-?\d+(?:\.\d+)?", text)
    if not m:
        return None
    v = float(m.group(0))
    return v / 100 if "%" in text else v


def _frac(text: str) -> Optional[float]:
    """Fractions (precision, null rate): '0.90' stays, '90%' -> 0.9, bare '2' (>1) -> 0.02."""
    v = _num(text)
    if v is None:
        return None
    return v / 100 if (v > 1 and "%" not in text) else v


def parse_model_card(html: str) -> SlaThresholds:
    p = _Rows()
    p.feed(html or "")
    kv: dict[str, str] = {}
    for row in p.rows:
        if len(row) >= 2:
            kv[re.sub(r"[^a-z ]", "", row[0].lower()).strip()] = row[1]
    sla = SlaThresholds()
    if (v := _frac(kv.get("min precision", ""))) is not None:
        sla.min_precision = v
    if (v := _num(kv.get("max psi", ""))) is not None:
        sla.max_psi = v
    if (v := _frac(kv.get("max null rate", ""))) is not None:
        sla.max_null_rate = v
    sla.owner = kv.get("owner") or None
    sla.previous_stable_version = kv.get("previous stable version") or None
    return sla
