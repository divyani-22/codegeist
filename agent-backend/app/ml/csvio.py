"""One CSV reader for the API and the CLIs.

pandas' default turns the strings "NA", "N/A", "None" into missing values, so a `region` column with the real value
"NA" (North America) silently became 40% null and raised a false data-quality breach. Only empty cells and the words
null / NULL / NaN / nan count as missing here.
"""
from __future__ import annotations

import io
from typing import Union

import pandas as pd

MISSING = ["", "null", "NULL", "NaN", "nan"]


def read_csv_text(src: Union[str, bytes]) -> pd.DataFrame:
    buf = io.BytesIO(src) if isinstance(src, bytes) else io.StringIO(src)
    return pd.read_csv(buf, keep_default_na=False, na_values=MISSING)


def read_csv_path(path: str) -> pd.DataFrame:
    return pd.read_csv(path, keep_default_na=False, na_values=MISSING)
