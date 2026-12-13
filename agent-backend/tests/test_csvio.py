"""CSV loading must not turn real category values such as the region "NA" (North America) into missing data."""
import io

from app.ml.csvio import read_csv_text


def test_na_category_is_kept_but_blanks_and_null_words_are_missing():
    df = read_csv_text("region,zip\nNA,\nEMEA,null\nNA,12345\nAPAC,NaN\n")
    assert df["region"].tolist() == ["NA", "EMEA", "NA", "APAC"]
    assert df["zip"].isna().sum() == 3


def test_scenario_survives_a_csv_round_trip_without_phantom_nulls():
    from app.datasets.scenarios import load_scenario_data
    ref, _ = load_scenario_data("creditrank")
    back = read_csv_text(ref.to_csv(index=False))
    assert back.isna().sum().sum() == ref.isna().sum().sum()


def test_accepts_bytes():
    assert read_csv_text(b"a,b\n1,2\n").shape == (1, 2)
