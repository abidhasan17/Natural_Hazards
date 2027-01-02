"""Tropical cyclones at airports: the table against the gusts it is made from, the page against the table, and the published result against both."""
import json
import shutil
import subprocess

import numpy as np
import pandas as pd
import pytest
from conftest import ROOT

HOME = ROOT / "datasets" / "station-wind"


@pytest.fixture(scope="module")
def table():
    return pd.read_parquet(HOME / "data" / "cyclones.parquet"), pd.read_parquet(HOME / "data" / "peaks.parquet")


@pytest.fixture(scope="module")
def web():
    return json.loads((ROOT / "data" / "cyclone-gusts.json").read_text(encoding="utf-8"))


def test_gusts_on_record(table):
    """Three gusts that the reports of the National Hurricane Center have, too. The third is one that an earlier rule threw out."""
    t = table[0].set_index(["cyclone", "icao"])
    for key, kt, at in ((("Laura 2020", "KLCH"), 116, "2020-08-27 06:42"), (("Charley 2004", "KMCO"), 91, None), (("Michael 2018", "KMAI"), 89, "2018-10-10 19:22")):
        row = t.loc[key]
        assert round(row["gust_kt"]) == kt
        assert at is None or row["gust_time_utc"] == pd.Timestamp(at)
    broken = table[1][(table[1]["icao"] == "KABY") & (table[1]["date"] == "2006-06-13")]
    assert broken["speed_kt"].iloc[0] > 120 and broken["doubtful"].iloc[0]                 # 125 knots, with 22 in the report


def test_strongest_of_the_same_days(table):
    """Another way to the same gust: join all gusts of the airport, keep the days of the passage, take the strongest."""
    t, p = table
    t = t.reset_index()
    j = t.merge(p[~p["doubtful"]][["icao", "date", "speed_kt"]], on="icao")
    top = j[j["date"].between(j["first_day"], j["last_day"])].groupby("index")["speed_kt"].max()
    assert len(top) > 1700
    assert np.allclose(t.loc[top.index, "gust_kt"], top)
    weak = t.loc[~t.index.isin(top.index), "gust_kt"].dropna()
    assert len(weak) and (weak < 30).all()                                                  # the rest comes from the daily archive
    assert (t["nearest_km"] <= 300).all() and (t["model_radius_km"] > 0).all() and not t.duplicated(["storm_id", "icao"]).any()


def test_result(table, web):
    """The share that the pages and documents name, computed again from the table."""
    r = json.loads((HOME / "cyclone-model.json").read_text())
    assert r == web["result"]
    t = table[0]
    w = t[(t["model_wind_kt"] * 1.11 >= 50) & t["model_day_measured"] & t["gust_kt"].notna() & (t["hours_without_wind"] < 3)]
    share = w["gust_adjusted_kt"] / (w["model_wind_kt"] * 1.11)
    assert (len(w), w["storm_id"].nunique()) == (r["passages"], r["storms"])
    assert share.median() == pytest.approx(r["ratio"][0], abs=5e-4)
    lo, hi = r["ratio_interval"]
    assert lo < share.median() < hi and hi - lo < 0.06
    assert r["test"]["typical_miss_kt"] < r["test"]["typical_miss_without_model_kt"]
    turn = (w["gust_direction_deg"] - w["model_direction_then_deg"] + 180) % 360 - 180
    assert turn.median() == pytest.approx(r["turn"][0], abs=0.5)


def test_numbers_in_words():
    """Where the result is written out by hand, it is the one of the data."""
    r = json.loads((HOME / "cyclone-model.json").read_text())
    share, miss = f"{int(100 * r['ratio'][0] + 0.5)}%", r["test"]["typical_miss_kt"]
    for path in ("README.md", "assets/js/pages/sources.js"):
        text = (ROOT / path).read_text(encoding="utf-8")
        assert all(w in text for w in (f"{r['passages']} passages", f"{share} of its gusts over open water", f"typically misses by {miss} kt")), path
    log = (ROOT / "docs" / "CHANGELOG.md").read_text(encoding="utf-8")
    assert f"Airports measured {share} of the gust" in log and f"by {miss} knots" in log


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
def test_page(web, table):
    q = json.loads(subprocess.run(["node", str(ROOT / "tests" / "landfall.mjs")], input=json.dumps({"years": [2004, 2018, 2020]}), capture_output=True, text=True, check=True).stdout)
    same = pd.DataFrame(q["same"], columns=["sid", "icao", "file", "page"])
    off = (same["file"] - same["page"]).abs()
    strong = same["file"] >= 30
    assert strong.sum() > 150 and (off[strong] <= 0.1).mean() > 0.98 and off[strong].max() < 1 and off.max() < 8    # the page looks at six hours around the peak, the file at whole days
    far = pd.DataFrame(q["tuned"], columns=["icao", "km", "usual", "wider"])
    assert (far.loc[far["km"] > 100, "wider"] > far.loc[far["km"] > 100, "usual"]).all()   # a wider storm brings more wind to far airports
    assert q["ids"] == ["LCH", "PHNL", "PASI"]
    for svg in q["charts"]:
        assert svg.startswith("<svg") and "NaN" not in svg and "undefined" not in svg
    assert all(n in q["charts"][0] for n in ("KAAA", "KBBB", "KCCC"))
    rows, t = [(s, r[0], r[1]) for s, v in web["storms"].items() for r in v], table[0].set_index(["storm_id", "icao"])["gust_kt"]
    assert all((g is None and np.isnan(t[s, i])) or abs(t[s, i] - g) < 0.06 for s, i, g in rows)
