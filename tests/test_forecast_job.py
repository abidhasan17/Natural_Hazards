"""The job of the forecast: which forecasts are kept for the marks, and the check whether the marks keep up."""
import json
from datetime import datetime

from forecast import keep
from forecast_grade import late


def test_late(tmp_path):
    for name, days in (("2027010216", ["2027-01-02", "2027-01-03"]), ("2027010322", ["2027-01-03", "2027-01-04"])):
        (tmp_path / "kept" / name).mkdir(parents=True)
        (tmp_path / "kept" / name / "forecast.json").write_text(json.dumps({"days": [{"date": d} for d in days]}))
    assert late(tmp_path, datetime(2027, 1, 8, 11)) == []                     # the second of January ended on the third at 12 UTC, five days before
    assert late(tmp_path, datetime(2027, 1, 8, 13)) == ["2027-01-02"]
    (tmp_path / "record.json").write_text(json.dumps({"days": {"2027-01-02": {}}}))
    assert late(tmp_path, datetime(2027, 1, 10, 13)) == ["2027-01-03", "2027-01-04"]


def test_evenings_are_kept(tmp_path):
    """One forecast a day, the one from NOAA's run of 12 UTC. Another one stands in only until it comes."""
    for f in ("near.gz", "main.gz"):
        (tmp_path / f).write_bytes(b"x")

    def run(made, noaa):
        info = {"made": made + "Z", "noaa": noaa and noaa + "Z", "near": {"file": "near.gz"}, "areas": {"mainland": {"file": "main.gz"}}, "days": []}
        (tmp_path / "forecast.json").write_text(json.dumps(info))
        keep(tmp_path, info)
        return sorted(p.name for p in (tmp_path / "kept").glob("*"))
    assert run("2027-01-02T16:29", "2027-01-02T06:00") == ["2027010216"]                 # the very first one is kept, whatever it is
    assert run("2027-01-02T19:42", "2027-01-02T12:00") == ["2027010219"]                 # the evening takes its place
    assert run("2027-01-02T20:30", "2027-01-02T12:00") == ["2027010219"]                 # made by hand once more: nothing changes
    assert run("2027-01-03T01:42", "2027-01-02T18:00") == run("2027-01-03T13:42", "2027-01-03T06:00") == ["2027010219"]
    assert run("2027-01-03T19:42", "2027-01-03T12:00") == ["2027010219", "2027010319"]
    assert run("2027-01-04T20:42", None) == ["2027010219", "2027010319"]                 # NOAA's experiment pauses on this evening
    assert run("2027-01-05T01:42", None) == ["2027010219", "2027010319", "2027010501"]   # after more than 30 hours another one stands in
    assert run("2027-01-18T19:42", "2027-01-18T12:00") == ["2027011819"]                 # old ones go after twelve days
