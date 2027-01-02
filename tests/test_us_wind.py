"""The thunderstorm wind reports as they lie in the repository: sound in themselves, every change listed, and right for events that are well known."""
import json

import numpy as np
import pandas as pd
import pytest
from conftest import ROOT

HOME = ROOT / "datasets" / "us-thunderstorm-wind"


@pytest.fixture(scope="module")
def d():
    return pd.read_parquet(HOME / "data" / "reports.parquet")


@pytest.fixture(scope="module")
def c():
    return pd.read_parquet(HOME / "data" / "corrections.parquet")


def has(d, code):
    return d["flags"].str.contains(rf"(?:^| ){code}(?: |$)", regex=True)


def test_reports_are_counted_once(d):
    counts = json.loads((HOME / "counts.json").read_text())
    assert d["report_id"].is_unique and len(d) == counts["reports"]
    assert d["event_id"].dropna().is_unique and d["spc_line"].dropna().is_unique
    assert d["join"].eq("only SPC").equals(d["event_id"].isna()) and d["join"].eq("only Storm Events").equals(d["spc_line"].isna())
    assert d["begin_utc"].is_monotonic_increasing


def test_speeds_say_what_they_are(d):
    assert d["speed_kt"].isna().equals(d["speed_kind"].eq("no speed")) and d["speed_kt"].dropna().gt(0).all()
    assert np.allclose(d["speed_mph"].dropna(), d["speed_kt"].dropna() * 1.150779)
    assert not d.loc[d["begin_utc"].dt.year < 1995, "speed_kind"].str.contains("measured|estimated").any()      # nobody said so then
    plain = d["speed_status"].eq("as listed")
    assert np.allclose(d.loc[plain, "speed_kt"], d.loc[plain, "storm_events_speed_kt"].fillna(d.loc[plain, "spc_speed_kt"]))


def test_every_change_is_listed(d, c):
    slips = c[c["rule"].eq("mph-as-knots")].set_index("record")
    mine = d[d["speed_status"].eq("typed in mph, corrected")].set_index("report_id")
    assert set(slips.index) == set(mine.index) == set(d.loc[has(d, "V5"), "report_id"])
    assert np.allclose(slips["original"].astype(float).reindex(mine.index) / 1.150779, mine["speed_kt"])
    assert c["rule"].eq("zone-1992").sum() == d["time_status"].eq("zone corrected (1992)").sum()
    assert c["rule"].eq("zone-2004").sum() == d["time_status"].isin(["SPC list corrected (2004)", "zone inferred (2004)"]).sum()
    assert not c["record"].str.endswith(".0").any()


def test_times(d):
    assert (d["begin_local_standard"] - d["begin_utc"]).dt.total_seconds().div(3600).eq(d["utc_offset_standard_h"]).all()
    gap = (d["storm_events_begin_utc"] - d["spc_begin_utc"]).dt.total_seconds() / 60
    assert gap.equals(d["begin_difference_min"])


def test_places(d):
    assert d["lat"].isna().equals(d["lon"].isna()) and d["lat"].isna().equals(has(d, "P1"))
    assert d["lat"].dropna().between(13, 72).all() and (d["lon"].dropna().between(-180, -60) | d["lon"].dropna().between(140, 180)).all()
    assert d["county_gap_km"].le(5).sum() > 0.98 * d["county_gap_km"].notna().sum()


def test_zero_is_not_unknown(d):
    assert d.loc[d["damage_status"].eq("stated zero"), "damage_usd"].eq(0).all()
    assert d.loc[d["damage_status"].eq("not recorded"), ["damage_usd", "damage_low_usd"]].isna().all().all()
    assert d.loc[d["begin_utc"].dt.year < 1995, "damage_usd"].isna().all()


def test_known_events(d):
    """The derecho of 10 August 2020 in Iowa: 140 mph estimated from damage in Linn County, 126 mph measured in Benton County. And a tropical storm."""
    day = d[d["begin_utc"].between("2020-08-10 12:00", "2020-08-11 12:00")]
    iowa = day[day["state"].eq("Iowa")]
    best = iowa.sort_values("speed_kt", ascending=False).groupby("speed_kind")[["county", "speed_mph"]].first()
    assert len(day) > 500 and best.loc["estimated gust", "county"] == "Linn County" and best.loc["estimated gust", "speed_mph"] == pytest.approx(140, abs=1)
    assert best.loc["measured gust", "county"] == "Benton County" and best.loc["measured gust", "speed_mph"] == pytest.approx(126, abs=1)
    bill = d[d["cyclone"].eq("Bill 2015")]
    assert len(bill) > 100 and bill["cyclone_km"].le(500).all() and has(bill, "N2").all()


def test_documents_tell_the_same_numbers(d, c):
    text = (HOME / "README.md").read_text() + (HOME / "METHODOLOGY.md").read_text()
    for n in (len(d), d["speed_kind"].eq("measured gust").sum(), d["speed_kt"].isna().sum(), len(c), *c["rule"].value_counts(), d["spc_line"].notna().sum(), has(d, "T3").sum()):
        assert f"{n:,}" in text, n
