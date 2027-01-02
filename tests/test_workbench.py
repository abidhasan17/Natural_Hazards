"""The Research Workbench of the website and its twin in Python give the same numbers, for every kind of question and every table."""
import json
import math
import shutil
import subprocess

import numpy as np
import pandas as pd
import pytest
from conftest import ROOT

from science import workbench as W

CATALOG = json.loads((ROOT / "datasets" / "catalog.json").read_text())
ASKED = [
    {"data": "us-tornado", "from": 1995, "to": 2025, "where": [{"column": "rating", "min": 1}], "view": {"column": "length_mi", "x": "rating", "log": True}},
    {"data": "us-tornado", "from": 1954, "to": 2026, "months": [3, 4, 5], "place": {"in": ["Oklahoma", "Kansas"]}, "without": ["P3", "T3"], "view": {"column": "width_yd", "x": "length_mi", "log": True, "logx": True}},
    {"data": "us-tornado", "from": "2011-04-20", "to": "2013-06-15", "place": {"circle": [35.2, -97.4, 250]}, "view": {"column": "wind_mph", "x": "width_yd", "unit": "m/s"}},
    {"data": "us-thunderstorm-wind", "from": 2006, "to": 2025, "where": [{"column": "speed_kind", "in": ["measured gust"]}, {"column": "speed_kt", "min": 50}], "without": ["N1", "N2", "N3"], "view": {"column": "speed_kt", "unit": "mph"}},
    {"data": "us-thunderstorm-wind", "from": 2000, "to": 2025, "place": {"polygon": [[40.0, -104.0], [40.0, -95.5], [43.5, -96.0], [43.0, -104.0]]}, "where": [{"column": "speed_kt", "min": 65, "empty": False}], "view": {"column": "damage_usd", "log": True}},
    {"data": "us-thunderstorm-wind", "from": 1990, "to": 2026, "place": {"counties": [40109, 40027, 48113]}, "view": {"column": "speed_kt", "x": "tornado_km"}},
    *({"data": t["id"], **t["start"], "view": {"column": t["intensity"]}} for t in CATALOG["tables"] if t["id"] not in ("us-tornado", "us-thunderstorm-wind")),
]


@pytest.fixture(scope="module")
def page():
    """What the code of the website answers."""
    if not shutil.which("node"):
        pytest.skip("needs Node.js to run the code of the page")
    return json.loads(subprocess.run(["node", str(ROOT / "tests" / "workbench.mjs")], input=json.dumps(ASKED), capture_output=True, text=True, check=True).stdout)


def same(a, b, rel=1e-9):
    """Equal numbers, where the page writes null for what is not a number."""
    a, b = (np.array([np.nan if v is None else v for v in x], float) for x in (a, b))
    return len(a) == len(b) and np.allclose(a, b, rtol=rel, atol=1e-12, equal_nan=True)


@pytest.mark.parametrize("k", range(len(ASKED)), ids=[q["data"] + str(i) for i, q in enumerate(ASKED)])
def test_page_and_python_agree(page, k):
    q, got, v = ASKED[k], page[k], ASKED[k]["view"]
    info = next(t for t in CATALOG["tables"] if t["id"] == q["data"])
    table = pd.read_parquet(ROOT / info["file"])
    d = W.select(table, info, q)
    assert got["link"] and got["n"] == len(d) > 0 and got["ids"] == [d["id"].iloc[i] for i in (0, len(d) // 2, len(d) - 1)]
    r = W.by_year(d, info, q)
    assert same(got["count"]["value"], r["value"]) and got["count"]["used"] == r["used"]
    if r["used"] >= 5:
        assert same([got["count"][c] for c in ("mean", "lo", "hi")], [r[c] for c in ("mean", "lo", "hi")])
        assert same([*got["count"]["poisson"], *got["count"]["dispersion"].values()], [*r["poisson"], *r["dispersion"].values()], 1e-6)
    if "trend" in r:
        assert same([got["count"]["trend"][c] for c in ("S", "z", "p", "slope", "lo", "hi", "start", "lag1")], [r["trend"][c] for c in ("S", "z", "p", "slope", "lo", "hi", "start", "lag1")], 1e-7)
    m = W.by_month(d, info, q)
    assert same([x["mean"] for x in got["month"]["months"]], m["mean"]) and same([x["hi"] for x in got["month"]["months"]], m["hi"]) and same([x["lo"] for x in got["month"]["months"]], m["lo"])
    assert same(got["hour"]["hours"], W.by_hour(d, info))
    if "lon" in d:
        assert same(got["sun"]["hours"], W.by_hour(d, info, "sun"))
    s = got["spread"]
    r = W.spread(d, info, v["column"], s["edges"], v.get("unit"), v.get("log"))
    assert s["n"] == r["n"] and same(s["counts"], r["counts"]) and same([s["mean"], s["sd"]], [r["mean"], r["sd"]])
    assert same([x for w in s["quantiles"] for x in (w["v"], *w["ci"])], [x for w in r["quantiles"] for x in w[1:]])
    assert same(got["sum"], W.by_year(d, info, q, {"column": v["column"], "how": "sum"})["value"]) and same(got["median"], W.by_year(d, info, q, {"column": v["column"], "how": "median"}, v.get("unit"))["value"])
    if "x" in v:
        a, b = got["joint"], W.joint(d, info, v["x"], v["column"], got["joint"]["edges"], v.get("unit"), v.get("logx"), v.get("log"))
        assert a["n"] == b["n"] and same([a["rank"][c] for c in ("rho", "lo", "hi")], [b["rank"][c] for c in ("rho", "lo", "hi")])
        assert same([x for w in a["medians"] for x in (w["n"], w["median"], *w["ci"])], [x for w in b["medians"] for x in (w["n"], w["median"], *w["ci"])])
    land = json.loads((ROOT / "datasets" / "tables" / "us-grid.json").read_text())["land"] if info["region"] == "United States" else None
    if "lat" in d:
        g, _ = W.density(d, info, q, 1.5, land)
        assert same([got["map"]["sum"], got["map"]["top"]], [np.nansum(g), np.nanmax(g)]) and got["map"]["where"] == int(np.nanargmax(g))


def test_numbers_on_their_own(page):
    got, a, b = page[-1], [3, 9, 4, 4, 12, 7, 5, 8, 30, 6], [1, 2, 5, 2, 0, 3, 1, 4]
    assert same([got["ratio"][k] for k in ("ratio", "lo", "hi")], W.ratio_interval(a, b))
    assert same([v for w in got["poisson"] for v in w], [v for k in (0, 1, 250) for v in W.poisson_interval(k)])
    assert same([v for w in got["share"] for v in w], [v for k, n in ((0, 9), (1, 43668), (30, 40)) for v in W.share_interval(k, n)])
    assert same(W.share_interval(30, 40), W.stats.binomtest(30, 40).proportion_ci(method="wilson"))
    assert got["two"]["D"] == pytest.approx(W.stats.ks_2samp(a, b).statistic)
    assert got["area"][0] == pytest.approx(math.pi * 1e4, rel=1e-4)


def test_known_answers():
    """Numbers that can be looked up: the deadliest year since 1950, and the busiest day."""
    info = next(t for t in CATALOG["tables"] if t["id"] == "us-tornado")
    d = pd.read_parquet(ROOT / info["file"])
    dead = W.by_year(d, info, {"from": 1950, "to": 2025}, {"column": "deaths", "how": "sum"})
    assert dead["value"].max() == dead["value"][2011 - 1950] == 553
    day = W.select(d, info, {"from": "2011-04-27", "to": "2011-04-27"})
    assert 195 <= len(day) <= 225 and day["deaths"].sum() > 300


def test_catalog_describes_the_files():
    import hashlib
    for t in CATALOG["tables"]:
        raw, d = (ROOT / t["file"]).read_bytes(), pd.read_parquet(ROOT / t["file"])
        assert hashlib.sha256(raw).hexdigest() == t["sha256"] and len(raw) == t["bytes"] and len(d) == t["rows"]
        assert list(d.columns) == [c["name"] for c in t["columns"]] and d["id"].is_unique
        assert t["time"] in d and t["place"] in d and t["intensity"] in d and t["limits"] and t["sources"]
        for c in t["columns"]:
            assert (d[c["name"]].dtype.kind in "iuf") == (c["kind"] == "number"), (t["id"], c["name"])
            assert c["kind"] != "text" or d[c["name"]].notna().all()
