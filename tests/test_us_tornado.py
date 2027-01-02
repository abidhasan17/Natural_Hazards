"""The tornado database as it lies in the repository: sound in itself, the same as the website, and right for tornadoes that are well known."""
import csv
import json

import numpy as np
import pandas as pd
import pytest
from conftest import ROOT

from science import registry

HOME = ROOT / "datasets" / "us-tornado"


@pytest.fixture(scope="module")
def t():
    return pd.read_parquet(HOME / "data" / "tornadoes.parquet")


@pytest.fixture(scope="module")
def s():
    return pd.read_parquet(HOME / "data" / "segments.parquet")


def slug(i):
    return str(i) if i > 0 else f"{-i // 10 ** 6}n{-i % 10 ** 6}"


def test_numbers_are_unique_and_registered(t):
    rows = registry.read("us-tornado")
    registry.check(rows)
    assert t["tornado_id"].is_unique and t["website_id"].is_unique
    active = {r["id"]: r for r in rows if r["status"] == "active"}
    assert sum(r["status"] == "merged" for r in rows) == 10                # nine entries kept twice by Storm Events, and a piece of another tornado
    assert set(t["tornado_id"]) == set(active)
    assert all(slug(int(active[i]["website"])) == w for i, w in zip(t["tornado_id"], t["website_id"]))


def test_unknown_is_empty_and_never_zero(t):
    for value, status in (("length_mi", "length_status"), ("width_yd", "width_status")):
        assert t[value].isna().equals(t[status].eq("not recorded"))
        assert t[value].dropna().gt(0).all()
    assert t["end_lat"].isna().equals(t["end_position_status"].eq("not recorded"))
    assert t["duration_min"].isna().equals(t["end_status"].eq("not recorded")) and t["duration_min"].dropna().between(0, 24 * 60).all()
    since = t["begin_utc"].dt.year >= 1996
    assert t.loc[since, "damage_usd"].isna().equals(t.loc[since, "damage_status"].eq("not recorded"))
    assert t.loc[t["damage_status"].eq("stated zero"), "damage_usd"].eq(0).all()
    assert t.loc[~since, "damage_usd"].isna().all() and t.loc[t["damage_status"].eq("class"), ["damage_low_usd", "damage_high_usd"]].notna().all().all()


def test_winds_say_what_they_are(t):
    assert t["wind_mph"].notna().equals(t["wind_kind"].eq("estimated from damage"))
    assert t.loc[t["wind_mph"].notna(), "begin_utc"].min() >= pd.Timestamp("2007-02-01")
    limits = [65, 86, 111, 136, 166, 201, 400]
    w = t[t["wind_mph"].notna()]
    assert all(limits[r] <= v < limits[r + 1] for r, v in zip(w["rating"], w["wind_mph"]))


def test_local_time_is_utc_plus_offset(t):
    assert (t["begin_local_standard"] - t["begin_utc"]).dt.total_seconds().div(3600).equals(t["utc_offset_standard_h"].astype("float64"))
    assert t["utc_offset_standard_h"].isin([-4, -5, -6, -7, -8, -9, -10, 10]).all()


def test_every_row_is_accounted_for(t, s):
    lines = pd.read_parquet(HOME / "data" / "spc_lines.parquet")
    used = [int(n) for q in t["spc_lines"] for n in q.split()]
    assert len(used) == len(set(used)) == len(lines) and (lines["tornado_id"] != "").all()
    events = [int(e) for q in t["event_ids"] for e in q.split()]
    assert len(events) == len(set(events)) == (s["tornado_id"] != "").sum()
    assert s.loc[s["tornado_id"] == "", "join"].isin(["none", "repeats another entry"]).all()
    assert t.loc[t["spc_lines"] != "", "deaths_direct"].sum() == pd.to_numeric(lines["fat"]).sum()


def test_same_as_the_website(t):
    j = json.loads((ROOT / "data" / "tornadoes.json").read_text())
    few = lambda k: dict(zip(j[k][0::2], j[k][1::2]))
    w = t.set_index("website_id").loc[[slug(i) for i in j["id"]]]
    begin = pd.Timestamp("1950-01-01") + pd.to_timedelta(np.cumsum(j["t"]), unit="m")
    assert len(t) == j["n"] and (abs(w["begin_utc"].to_numpy() - begin.to_numpy()) < np.timedelta64(60, "s")).all()
    assert ["u" if pd.isna(r) else str(r) for r in w["rating"]] == list(j["r"])
    assert (w["width_yd"].fillna(0).astype(int).to_numpy() == np.array(j["w"])).all()
    assert (abs(w["length_mi"].fillna(0).to_numpy() * 10 - np.array(j["l"])) < 0.51).all()
    dead, usd = few("dead"), few("usd")
    assert all(dead.get(i, 0) == v for i, v in enumerate(w["deaths_direct"]))
    assert all(abs(usd.get(i, 0) - (0 if v != v else v) / 1000) <= 0.5 for i, (v, y) in enumerate(zip(w["damage_usd"], w["begin_utc"].dt.year)) if y >= 1996)


def test_old_addresses_lead_to_a_page(t):
    alias = json.loads((ROOT / "data" / "tornado-alias.json").read_text())
    pages = set(t["website_id"])
    assert all(slug(i) in pages for i in alias.values()) and not set(alias) & pages


KNOWN = [  # local date, state, rating, deaths, begin in UTC: from the published accounts of these tornadoes
    ("1974-04-03", "Ohio", 5, 36, None), ("1999-05-03", "Oklahoma", 5, 36, None), ("2007-05-04", "Kansas", 5, 11, None), ("2011-05-22", "Missouri", 5, 158, "22:34"), ("2013-05-20", "Oklahoma", 5, 24, "19:56"), ("1993-08-06", "Virginia", 4, 4, "17:30")]


@pytest.mark.parametrize("day, state, rating, deaths, clock", KNOWN)
def test_well_known_tornadoes(t, day, state, rating, deaths, clock):
    hit = t[t["begin_local_standard"].dt.strftime("%Y-%m-%d").eq(day) & t["state"].eq(state) & t["rating"].eq(rating).fillna(False) & t["deaths_direct"].eq(deaths)]
    assert len(hit) == 1
    assert clock is None or hit["begin_utc"].iloc[0].strftime("%H:%M") == clock


def test_two_tornadoes_of_2006_have_their_own_pieces(t, s):
    day = t[t["begin_utc"].between("2006-03-13 01:00", "2006-03-13 01:26") & t["state"].eq("Illinois")]
    of = s[s["tornado_id"].isin(day["tornado_id"])].groupby("tornado_id")["length_mi"].sum().round(1)
    assert sorted(of) == [3.5, 11.8, 67.0]


def test_corrections_keep_the_old_value():
    c = pd.read_parquet(HOME / "data" / "corrections.parquet")
    assert c[["rule", "record", "field", "original", "reason"]].ne("").all().all()
    assert set(c["rule"]) <= {"spc-hour", "one-tornado", "repeated", "zone-6", "no-end", "no-place", "rating"}


def test_dictionary_covers_every_column():
    words = list(csv.DictReader(open(ROOT / "science" / "dictionary" / "us-tornado.csv", encoding="utf-8")))
    for path in (HOME / "data").glob("*.parquet"):
        said = {w["column"] for w in words if w["table"] == path.stem}
        assert "*" in said or set(pd.read_parquet(path).columns) == said, path.stem
    codes = {r["flag"] for r in csv.DictReader(open(ROOT / "science" / "dictionary" / "us-tornado-flags.csv", encoding="utf-8"))}
    t = pd.read_parquet(HOME / "data" / "tornadoes.parquet", columns=["flags"])
    assert {f for q in t["flags"] for f in q.split()} <= codes
