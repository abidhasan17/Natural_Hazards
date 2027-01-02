"""The reader of one-minute files and the measures of a gust, with lines and curves whose answer is known."""
import json

import numpy as np
import pandas as pd
import pytest
from conftest import ROOT

from science import gust_shape as G

# real lines of NCEI data set 6405: one, two and three visibility sensors, no sensor, missing wind
LINES = [("23055KGDP GDP2012010205301230    0.183  N                               53   23   52   24                       ", (53, 23, 52, 24)), ("13967KOKC OKC2014060215342134   0.100 D                 0.116 D     163     7   165   11    35R60+              ", (163, 7, 165, 11)),
         ("14739KBOS BOS2005030205301030   0.067 N     0.062 N     0.050 N     277    13   272   17    04R60+              ", (277, 13, 272, 17)), ("03957KP28 P282021062517242324                                          193   37  181   62                       ", (193, 37, 181, 62)),
         ("94846KORD ORD2020080210091609    0.077  D                  0.116  D     M    M   265    6   10L60+              ", (-1, -1, 265, 6))]


@pytest.mark.parametrize("line, wind", LINES)
def test_lines(line, wind):
    got = G.parse("half a line\n" + line + "\n", int(line[13:17]))
    at = pd.Timestamp(f"{line[13:17]}-{line[17:19]}-{line[19:21]} {line[25:27]}:{line[27:29]}")           # the second clock is UTC
    at += pd.Timedelta(days=int(line[25:29] < line[21:25]))
    assert got == {int((at - pd.Timestamp("1970-01-01")).total_seconds() // 60): wind}


def curve(gust, mean, before=180, after=180):
    a = np.zeros((121, 4))
    a[:, 0], a[:, 2] = np.where(np.arange(121) < 58, before, after), np.where(np.arange(121) < 58, before, after)
    a[:, 1], a[:, 3] = mean, gust
    return a


def test_a_gust_out_of_calm():
    """10 kt for an hour, 30 kt one minute before, 60 kt, then down by 5 kt a minute; the wind turns from south to west."""
    t = np.arange(-60, 61)
    gust = np.where(t < -1, 12, np.where(t == -1, 30, np.maximum(60 - 5 * t, 12)))
    m = G.measure(curve(gust, np.where(t < -1, 10, np.maximum(40 - 4 * np.abs(t), 10)), 180, 270))
    assert m["gust_kt"] == 60 and m["minute"] == 0 and m["gust_factor_2"] == 1.5
    assert m["rise_min"] == 2 and m["fall_min"] == 7                   # 12 kt two minutes before; 25 kt seven minutes after
    assert m["near_peak_min"] == 3 and m["turn_deg"] == pytest.approx(90) and m["before"] == pytest.approx(10 / 60)


def test_a_gust_in_steady_wind():
    gust = np.full(121, 40.0)
    gust[60] = 50
    m = G.measure(curve(gust, np.full(121, 32.0)))
    assert np.isnan(m["rise_min"]) and np.isnan(m["fall_min"]) and m["near_peak_min"] == 121 and m["turn_deg"] == pytest.approx(0, abs=1e-9)
    assert m["gust_factor_10"] == pytest.approx(50 / 32) and m["gust_factor_60"] == pytest.approx(50 / 32)


def test_too_little():
    a = curve(np.full(121, 20.0), np.full(121, 15.0))
    a[:30] = -1
    assert G.measure(a) is None


def test_page_and_dataset_agree():
    page, d = json.loads((ROOT / "data" / "stations" / "shapes.json").read_text()), pd.read_parquet(ROOT / "datasets" / "station-wind" / "data" / "shapes.parquet")
    c = pd.read_parquet(ROOT / "datasets" / "station-wind" / "data" / "minutes.parquet")
    assert len(c) == 121 * len(d) and not d.duplicated(["icao", "time_utc"]).any() and page["airports"] == sorted(d["icao"].unique())
    for storm, n in page["gusts"].items():
        g = d[d["storm"].eq(storm) & d["in_sample"]]
        assert len(g) == n and page["measures"]["rise_min"][storm]["beyond"] == g["rise_min"].isna().sum()
        assert page["measures"]["gust_factor_2"][storm]["q"][2] == pytest.approx(g["gust_factor_2"].median(), abs=0.005)
    assert page["measures"]["gust_factor_60"]["thunderstorm"]["q"][2] > 1.5 * page["measures"]["gust_factor_60"]["large-scale"]["q"][2]
