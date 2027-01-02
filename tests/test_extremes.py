"""Extreme values: page and Python give the same numbers, both agree with a textbook and with SciPy, and the airport record is sound."""
import json
import shutil
import subprocess

import numpy as np
import pandas as pd
import pytest
from conftest import ROOT
from scipy import stats

import extremes as X

ALL = ["large-scale", "thunderstorm", "tropical cyclone"]
ASKED = [
    {"station": "KOKC", "storms": ALL, "method": "maxima", "distribution": "gumbel"}, {"station": "KOKC", "storms": ["thunderstorm"], "method": "maxima", "distribution": "gev", "adjusted": False}, {"station": "KLCH", "storms": ALL, "method": "maxima", "distribution": "square"},
    {"station": "KMCO", "storms": ALL, "method": "peaks", "distribution": "exponential", "threshold": 38}, {"station": "KDSM", "storms": ["large-scale", "thunderstorm"], "method": "peaks", "distribution": "pareto", "threshold": 40}, {"station": "KABY", "storms": ALL, "method": "maxima", "distribution": "gumbel", "doubtful": True},
]
# Yearly highest sea level at Port Pirie, 1923 to 1987, in meters: Coles (2001), table in section 1.2, as in the R package ismev
SEA = [4.03, 3.83, 3.65, 3.88, 4.01, 4.08, 4.18, 3.80, 4.36, 3.96, 3.98, 4.69, 3.85, 3.96, 3.85, 3.93, 3.75, 3.63, 3.57, 4.25, 3.97, 4.05, 4.24, 4.22, 3.73, 4.37, 4.06, 3.71, 3.96, 4.06, 4.55, 3.79, 3.89, 4.11, 3.85, 3.86, 3.86, 4.21, 4.01, 4.11, 4.24, 3.96, 4.21, 3.74, 3.85, 3.88, 3.66, 4.11, 3.71, 4.18, 3.90, 3.78, 3.91, 3.72, 4.00, 3.66, 3.62, 4.33, 4.55, 3.75, 4.08, 3.90, 3.88, 3.94, 4.33]


def same(a, b, rel=1e-9):
    return np.allclose(np.array(a, float), np.array(b, float), rtol=rel, atol=1e-9, equal_nan=True)


@pytest.fixture(scope="module")
def page():
    if not shutil.which("node"):
        pytest.skip("needs Node.js")
    return json.loads(subprocess.run(["node", str(ROOT / "tests" / "extremes.mjs")], input=json.dumps(ASKED), capture_output=True, text=True, check=True).stdout)


@pytest.fixture(scope="module")
def record():
    return [pd.read_parquet(ROOT / "datasets" / "station-wind" / "data" / f"{n}.parquet") for n in ("peaks", "years")]


@pytest.mark.parametrize("k", range(len(ASKED)), ids=[f"{q['station']}-{q['method']}-{q['distribution']}" for q in ASKED])
def test_page_and_python_agree(page, record, k):
    parts, years, chosen = X.choose(*record, ASKED[k])
    got, r = page[k], X.analyse(parts, years, [10, 50, 100], rounds=300)
    assert got["years"] == years and got["n"] == len(chosen) and got["sizes"] == [len(p["values"]) for p in parts]
    assert same(got["maxima"], chosen.groupby("year")["v"].max())
    assert same([[q[c] for c in ("v", "lo", "hi")] for q in got["levels"]], [[q[c] for c in ("v", "lo", "hi")] for q in r["levels"]])
    assert same([[q["a2"], q["p"]] for q in got["fit"]], [[q["a2"], q["p"]] for q in r["fit"]])


def test_against_a_textbook():
    """Coles (2001) finds 3.87, 0.198 and -0.050 by maximum likelihood, and 4.30 m and 4.69 m for 10 and 100 years. L-moments come close, as they should."""
    m = X.fit_gev(np.sort(SEA))
    k, mu, sigma = stats.genextreme.fit(SEA, 0.05, loc=3.9, scale=0.2)
    assert mu == pytest.approx(3.87, abs=0.01) and sigma == pytest.approx(0.198, abs=0.002) and -k == pytest.approx(-0.050, abs=0.005)      # the data are the same
    assert m["mu"] == pytest.approx(3.87, abs=0.02) and m["sigma"] == pytest.approx(0.198, abs=0.01) and m["xi"] == pytest.approx(-0.05, abs=0.02)
    assert X.level(10, [m]) == pytest.approx(4.30, abs=0.02) and X.level(100, [m]) == pytest.approx(4.69, abs=0.04)


def test_distributions_equal_scipy():
    m, x = {"mu": 50, "sigma": 7, "xi": 0.1}, np.array([30, 45, 60, 90, 140.0])
    assert same(X.gev_cdf(x, m), stats.genextreme.cdf(x, -0.1, loc=50, scale=7)) and same(X.gev_inv(np.array([0.5, 0.98]), m), stats.genextreme.ppf([0.5, 0.98], -0.1, loc=50, scale=7))
    g = {"sigma": 6, "xi": -0.2}
    assert same(X.pareto_cdf(x - 29, g), stats.genpareto.cdf(x - 29, -0.2, scale=6)) and same(X.pareto_inv(np.array([0.5, 0.98]), g), stats.genpareto.ppf([0.5, 0.98], -0.2, scale=6))


def test_two_kinds_of_storm_together():
    """The joint level equals the one of a long simulation in which each year has both kinds."""
    parts, n, r = [{"threshold": 40, "rate": 3, "sigma": 6, "xi": -0.05}, {"threshold": 38, "rate": 5, "sigma": 5, "xi": 0.05}], 200000, np.random.default_rng(1)
    top = np.zeros(n)
    for m in parts:
        k = r.poisson(m["rate"], n)
        np.maximum.at(top, np.repeat(np.arange(n), k), stats.genpareto.rvs(m["xi"], loc=m["threshold"], scale=m["sigma"], size=k.sum(), random_state=r))
    assert X.level(50, parts) == pytest.approx(np.quantile(top, 0.98), rel=0.01)


def test_intervals_hold_the_truth():
    """Of records of 28 years drawn from a known distribution, about 95% of the intervals hold the true 50-year gust."""
    m, rng = {"mu": 50, "sigma": 7, "xi": 0.0}, np.random.default_rng(3)
    true = X.level(50, [m])
    hit = [q["lo"] <= true <= q["hi"] for q in (X.analyse([{"kind": "gumbel", "values": rng.gumbel(50, 7, 28)}], 28, [50], rounds=200)["levels"][0] for _ in range(150))]
    assert 0.85 <= np.mean(hit) <= 0.99


def test_record_is_sound(record):
    p, y = record
    s = pd.read_parquet(ROOT / "datasets" / "station-wind" / "data" / "stations.parquet")
    assert not p.duplicated(["icao", "date"]).any() and set(p["icao"]) == set(s["icao"]) and p["speed_kt"].ge(30).all()
    assert set(p["storm"]) == set(ALL) and p.loc[p["storm"].eq("tropical cyclone"), "cyclone"].ne("").all() and p.loc[p["storm"].ne("tropical cyclone"), "cyclone"].eq("").all()
    strong = p[p["speed_kt"].ge(40) & ~p["doubtful"]]
    assert strong["witness"].ne("").all() and strong["speed_kt"].max() < 130                 # no broken instrument among the gusts that count
    known = {("KLCH", "2020-08-27"): (116, "Laura 2020"), ("KMCO", "2004-08-13"): (91, "Charley 2004"), ("KBPT", "2005-09-24"): (91, "Rita 2005"), ("KFWA", "2022-06-13"): (85, ""), ("KIAH", "2023-06-21"): (84, "")}
    q = p.set_index(["icao", p["date"].dt.strftime("%Y-%m-%d")])
    for key, (kt, storm) in known.items():
        assert abs(q.loc[key, "speed_kt"] - kt) <= 1 and q.loc[key, "cyclone"] == storm and not q.loc[key, "doubtful"], key


def test_no_trend_is_left_by_the_instruments():
    """Reported yearly maxima rise, two-minute winds do not. The adjusted gusts must follow the two-minute winds."""
    r = json.loads((ROOT / "data" / "stations" / "index.json").read_text())["record"]
    slope = lambda v: 10 * stats.theilslopes(v, r["years"]).slope
    assert slope(r["reported"]) > 2 and abs(slope(r["two_minute"])) < 0.5 and abs(slope(r["adjusted"])) < 0.8
