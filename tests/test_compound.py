"""Hazards that come together: the page, the program to take along and the summary give the same numbers, and a made-up case has the known answer."""
import json
import shutil
import subprocess

import numpy as np
import pandas as pd
import pytest
from conftest import ROOT

import together as T

PATH = ROOT / "datasets" / "compound" / "data" / "county_days.parquet"
N = T.HAZARDS
ASKED = [{"a": "coastal flood", "b": "flash flood", "first": -1, "last": 1}, {"a": "tornado", "b": "flash flood", "first": 0, "last": 0, "from": 2005, "to": 2024, "months": [4, 5], "states": [1, 28]}, {"a": "ice storm", "b": "high wind", "first": 0, "last": 7, "states": [36, 23]}, {"a": "wildfire", "b": "flash flood", "first": 1, "last": 60, "states": [6]}]


def page(t, asked):
    if not shutil.which("node"):
        pytest.skip("needs Node.js")
    given = {"fips": t["fips"].tolist(), "day": t["day"].tolist(), "hazards": t["hazards"].tolist(), "asked": [{**q, "a": N.index(q["a"]), "b": N.index(q["b"])} for q in asked]}
    return json.loads(subprocess.run(["node", str(ROOT / "tests" / "together.mjs")], input=json.dumps(given), capture_output=True, text=True, check=True).stdout)


@pytest.fixture(scope="module")
def table():
    return pd.read_parquet(PATH)


def test_page_and_program_agree(table):
    for q, p in zip(ASKED, page(table, ASKED)):
        r = T.ask(table, q)
        assert p["n"] == r["n"] and p["seen"] == r["seen"] and sum(p["months"]) == r["seen"], q
        assert np.allclose([p[k] for k in ("usual", "ratio", "lo", "hi")], [r[k] for k in ("usual", "ratio", "lo", "hi")], rtol=1e-9), q


def test_page_and_summary_agree(table):
    s = json.loads((ROOT / "data" / "compound" / "summary.json").read_text())
    assert s["hazards"] == N
    some = [r for r in s["pairs"] if (r[0], r[1]) in {(0, 3), (3, 0), (8, 5), (10, 5), (6, 7)}]
    for r, p in zip(some, page(table, [{"a": N[r[0]], "b": N[r[1]], "first": -1, "last": 1} for r in some])):
        assert r[2:4] == [p["n"], p["seen"]] and r[4] == pytest.approx(p["usual"], abs=0.06)
        assert r[5:8] == pytest.approx([p["ratio"], p["lo"], p["hi"]], abs=0.006)


def test_known_answer():
    """One county. A on 1 June of every year; B the day after in 1996 to 2005, and on 20 June of all years. So 10 seen of 30, and no season effect from the 20th."""
    day = lambda y, m, d: (pd.Timestamp(y, m, d) - T.DAY0).days
    rows = [(1001, day(y, 6, 1), 1) for y in range(1996, 2026)] + [(1001, day(y, 6, 2), 8) for y in range(1996, 2006)] + [(1001, day(y, 6, 20), 8) for y in range(1996, 2026)]
    t = pd.DataFrame(rows, columns=["fips", "day", "hazards"]).sort_values(["fips", "day"])
    q = {"a": "tornado", "b": "flash flood", "first": 0, "last": 1}
    for r in (T.ask(t, q), page(t, [q])[0]):
        assert r["n"] == 30 and r["seen"] == 10
        assert r["usual"] == pytest.approx((10 * 9 + 20 * 10) / 29)    # each year is compared with the 29 others
