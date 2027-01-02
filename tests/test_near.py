"""The report for an address: distances, shaking and compact files, each against a second way to get it."""
import json
import math
import shutil
import struct
import subprocess

import numpy as np
import pandas as pd
import pytest
import shapely
from conftest import ROOT

KM = 111.195


def pack(storms):
    """Tracks as pipeline/tracks.py packs them: [(lat, lon, hour, kt), ...] for each storm."""
    rows, first = [r for s in storms for r in s], np.r_[0, np.cumsum([len(s) for s in storms])]
    col = lambda k, f, form: b"".join(struct.pack(form, f(r[k])) for r in rows)
    return struct.pack("<II", len(storms), len(rows)) + b"".join(struct.pack("<I", int(v)) for v in first) + col(0, lambda v: round(v * 100), "<h") + col(1, lambda v: round(v * 100), "<h") + col(2, lambda v: round(v * 10), "<H") + col(3, lambda v: 255 if v is None else v, "<B")


rng = np.random.default_rng(7)
PATHS = [[35.0, -97.0, 40.0, *(35 + rng.uniform(-0.8, 0.8, 1)), *(-97 + rng.uniform(-0.8, 0.8, 1)), *(35 + rng.uniform(-0.8, 0.8, 1)), *(-97 + rng.uniform(-0.8, 0.8, 1))] for _ in range(60)] + [[35.0, -97.0, 40.0, 35.1, -97.1, 35.1, -97.1]]
PLACES = [[35.339, -97.487, 40], [30.226, -93.217, 40], [39.74, -104.99, 80], [27.95, -82.46, 16], [47.25, -122.44, 40]]
FIPS = [40027, 22019, 53053, 15001, 36061]
ASKED = {
    "paths": PATHS, "places": PLACES, "fips": FIPS, "center": [30.0, 179.9, 100.0], "real": [[30.226, -93.217, 100.0]],
    # the first storm crosses the date line 55.6 km south of the place, its wind known at one end only; the second stays away
    "packed": list(pack([[(29.5, 178.0, 0, 50), (29.5, 179.0, 6, 80), (29.5, -179.0, 12, None), (29.5, -178.0, 18, 40)], [(10.0, 179.9, 0, 120), (12.0, 179.9, 6, 120)]])),
    "shaking": [[7.0, 20.0], [5.5, 10.0], [7.9, 200.0]], "rings": [[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]], [[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]]], "spots": [[3, 3], [1.5, 1.5], [5, 1], [0.5, 3.9]],
    "years": [[[2000, 2000, 2003, 2009, 1999, 2011], 2000, 2010], [[2000 + k % 11 for k in range(33)], 2000, 2010], [[2004] * 30 + [2000, 2001, 2002], 2000, 2010]],
    "hits": {"paths": [{"km": 10, "width": 0.2, "rating": 2}, {"km": 5, "width": 0.1, "rating": -1}], "share": [[1, 0, 0, 0, 0, 0], [1, 0.4, 0, 0, 0, 0], [1, 0.5, 0.2, 0, 0, 0]], "radius": 40, "years": 30}}


@pytest.fixture(scope="module")
def page():
    if not shutil.which("node"):
        pytest.skip("needs Node.js")
    return json.loads(subprocess.run(["node", str(ROOT / "tests" / "near.mjs")], input=json.dumps(ASKED), capture_output=True, text=True, check=True).stdout)


def test_paths_near_a_place(page):
    """Distance and length inside the circle, against Shapely."""
    for (lat, lon, r, a, o, b, p), got in zip(PATHS, page["paths"]):
        c = math.cos(math.radians(lat)) * KM
        line, spot = shapely.LineString([((o - lon) * c, (a - lat) * KM), ((p - lon) * c, (b - lat) * KM)]), shapely.Point(0, 0)
        far = shapely.distance(line, spot)
        if far > r:
            assert got is None
            continue
        assert got["near"] == pytest.approx(far, abs=1e-6)
        if line.length:
            assert got["share"] * line.length == pytest.approx(shapely.intersection(line, spot.buffer(r, quad_segs=2000)).length, abs=0.01)


def test_cyclones(page):
    (s,) = page["made"]
    assert s["i"] == 0 and s["near"] == pytest.approx(0.5 * 111.195, rel=2e-3) and s["h"] == pytest.approx(6 + 6 * 0.45, abs=0.05) and s["w"] == 80 and s["dir"] == pytest.approx(90, abs=1)
    storms = json.loads((ROOT / "data" / "storms.json").read_text())["columns"]
    best = max(page["real"][0], key=lambda h: h["w"] or 0)
    assert storms["name"][best["i"]] == "Laura" and storms["season"][best["i"]] == 2020 and best["w"] == 130 and best["near"] < 15


def test_shaking(page):
    """Equation of Allen, Wald and Worden (2012) for the distance from the focus."""
    for (m, r), got in zip(ASKED["shaking"], page["shaking"]):
        want = 2.085 + 1.428 * m - 1.402 * math.log(math.sqrt(r ** 2 + (-0.209 + 2.042 * math.exp(m - 5)) ** 2)) + (0.078 * math.log(r / 50) if r > 50 else 0)
        assert got == pytest.approx(want)


def test_rates(page):
    """Too few for an interval; three in every year, so no doubt; nearly all in one year, so much doubt."""
    few, even, burst = page["rates"]
    assert few["n"] == 4 and few["all"] == 11 and few["lo"] is None
    assert even["mean"] == even["lo"] == even["hi"] == 3
    assert burst["mean"] == 3 and burst["lo"] < 0.3 and burst["hi"] > 7


def test_inside(page):
    assert page["inside"] == [True, False, False, True]


def test_hits_of_a_point(page):
    area = math.pi * 40 ** 2 * 30
    assert page["hits"][:3] == pytest.approx([(10 * 0.2 + 5 * 0.1) / area, 10 * 0.2 * 0.5 / area, 10 * 0.2 * 0.2 / area])


def test_gusts_are_those_of_the_dataset(page):
    d = pd.read_parquet(ROOT / "datasets" / "us-thunderstorm-wind" / "data" / "reports.parquet", columns=["begin_utc", "lat", "lon", "speed_kt", "speed_kind", "repeats", "flags"])
    d = d[d["speed_kind"].eq("measured gust") & d["speed_kt"].ge(50) & d["begin_utc"].ge("2006-01-01") & ~d["repeats"] & d["lat"].notna() & ~d["flags"].str.contains(r"\bV4\b")]
    a, o = np.radians(d["lat"].round(2)), np.radians(d["lon"].round(2))
    for (lat, lon, r), (n, top) in zip(PLACES, page["gusts"]):
        b, p = math.radians(lat), math.radians(lon)
        km = 2 * 6371.0 * np.arcsin(np.sqrt(np.sin((a - b) / 2) ** 2 + np.cos(a) * math.cos(b) * np.sin((o - p) / 2) ** 2))
        near = d[km <= r]
        assert abs(n - len(near)) <= 1 and top == (round(near["speed_kt"].max()) if len(near) else 0)                     # a report on the edge of the circle may fall either way


def test_counties_are_those_of_the_dataset(page):
    t = pd.read_parquet(ROOT / "datasets" / "compound" / "data" / "county_days.parquet")
    year = (pd.Timestamp("1996-01-01") + pd.to_timedelta(t["day"], unit="D")).dt.year
    for f, (days, years) in zip(FIPS, page["counties"]):
        k = t["fips"].eq(f)
        for h in range(12):
            on = (t.loc[k, "hazards"].to_numpy() >> h & 1).astype(bool)
            assert days[h] == on.sum() and years[h] == year[k][on].nunique()


def test_heights_of_tsunamis(page):
    n, last, name, names, gauge, heights = page["runups"]
    assert n == gauge == heights and name == names - 1 and last < json.loads((ROOT / "data" / "tsunamis.json").read_text())["n"]
