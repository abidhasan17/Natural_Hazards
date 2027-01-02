"""The check whether the forecast's marks keep up: silent while a day is only slow, loud when it was forgotten."""
import json
from datetime import datetime

from forecast_grade import late


def test_late(tmp_path):
    for name, days in (("2027010216", ["2027-01-02", "2027-01-03"]), ("2027010322", ["2027-01-03", "2027-01-04"])):
        (tmp_path / "kept" / name).mkdir(parents=True)
        (tmp_path / "kept" / name / "forecast.json").write_text(json.dumps({"days": [{"date": d} for d in days]}))
    assert late(tmp_path, datetime(2027, 1, 8, 11)) == []                     # the second of January ended on the third at 12 UTC, five days before
    assert late(tmp_path, datetime(2027, 1, 8, 13)) == ["2027-01-02"]
    (tmp_path / "record.json").write_text(json.dumps({"days": {"2027-01-02": {}}}))
    assert late(tmp_path, datetime(2027, 1, 10, 13)) == ["2027-01-03", "2027-01-04"]
