"""
Thunderstorm wind reports in the United States since 1955 -> datasets/us-thunderstorm-wind/data/

    python science/provenance.py --fetch
    python science/us_wind.py                # about a minute and a half

One line for each report (reports), and every change that was made (corrections). Reports come from the list of the Storm
Prediction Center and from Storm Events. Since both hold the same reports, they are paired; both speeds are kept where they differ.

A report is not a wind measurement. Most have no instrument behind them, and many have no speed at all. The column speed_kind
says which is which.
"""
import io
import json
import re
import sys
import zipfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

sys.path[:0] = [str(Path(__file__).resolve().parent.parent), str(Path(__file__).resolve().parent.parent / "pipeline")]
import tornado_link as L                                                                   # noqa: E402
from common import RAW                                                                     # noqa: E402
from science.provenance import DATASETS, files                                             # noqa: E402

OUT, VERSION = DATASETS / "us-thunderstorm-wind" / "data", "0.9.0"
KEYS = ["spc_wind", "spc_format", "storm_events", "storm_events_format", "ibtracs", "counties"]
MPH = 1.150779                                                       # miles per hour in a knot
KIND = {"MG": "measured gust", "M": "measured gust", "EG": "estimated gust", "E": "estimated gust", "MS": "measured sustained", "ES": "estimated sustained"}
SPEED = re.compile(r"(\d{2,3})\s*(?:-\s*)?(?:mph|m\.p\.h|miles (?:per|an) hour)", re.I)
KNOTS = re.compile(r"(\d{2,3})\s*(?:-\s*)?(?:knots?|kts?)\b", re.I)


# ---- the two lists --------------------------------------------------------------------------------------------------------
def _rows(path):
    d = pd.read_csv(path, compression="gzip", dtype=str, keep_default_na=False, low_memory=False)
    return d[d["EVENT_TYPE"].str.strip().str.lower().eq("thunderstorm wind")].assign(file=path.name)


def storm_events():
    """All thunderstorm wind rows with their fields as text, and time, place and speed as numbers."""
    names = files("storm_events")
    kept = RAW / "science" / f"wind_rows_{len(names)}_{sum(p.stat().st_size for p in names)}.parquet"
    if not kept.exists():
        kept.parent.mkdir(parents=True, exist_ok=True)
        with ProcessPoolExecutor(4) as pool:
            pd.concat(pool.map(_rows, names, chunksize=4), ignore_index=True).to_parquet(kept)
    d = pd.read_parquet(kept)
    num = lambda c: pd.to_numeric(d[c], errors="coerce")
    t = pd.to_datetime(d["BEGIN_DATE_TIME"], format="%d-%b-%y %H:%M:%S")
    d["year"] = d["YEAR"].astype(int)
    t = t.where(t.dt.year <= d["year"] + 1, t - pd.DateOffset(years=100))
    d["offset"] = d["CZ_TIMEZONE"].str.strip().map({z: L.utc_offset(z) for z in d["CZ_TIMEZONE"].str.strip().unique()})
    d["b"] = t - pd.to_timedelta(d["offset"], unit="h")
    d["la"], d["lo"], d["kt"] = num("BEGIN_LAT"), num("BEGIN_LON"), num("MAGNITUDE").fillna(0)
    d["lost"] = d["la"].notna() & ~(d["la"].between(13, 72) & (d["lo"].between(-180, -60) | d["lo"].between(140, 180)))
    d.loc[d["lost"], ["la", "lo"]] = np.nan
    d["fips"] = num("STATE_FIPS").replace(L.TERRITORY).fillna(0).astype(int) * 1000 + np.where(d["CZ_TYPE"].str.strip().eq("C"), num("CZ_FIPS").fillna(0), 0).astype(int)
    return d


def spc():
    """The list of the Storm Prediction Center, as text, with time, place and speed as numbers. All its times are Central Standard Time."""
    z = zipfile.ZipFile(files("spc_wind")[0])
    d = pd.read_csv(io.BytesIO(z.read(z.namelist()[0])), dtype=str, keep_default_na=False, low_memory=False)
    assert d["tz"].eq("3").all()
    d.insert(0, "line", np.arange(len(d)) + 2)
    d["b"] = pd.to_datetime(d["date"] + " " + d["time"]) + pd.Timedelta(hours=6)
    num = lambda c: pd.to_numeric(d[c], errors="coerce")
    d["la"], d["lo"], d["kt"], d["year"] = num("slat"), num("slon"), num("mag").fillna(0), num("yr").astype(int)
    d["lost"] = ~(d["la"].between(13, 72) & (d["lo"].between(-180, -60) | d["lo"].between(140, 180)))
    d.loc[d["lost"], ["la", "lo"]] = np.nan
    d["fips"] = num("stf").fillna(0).astype(int) * 1000 + num("f1").fillna(0).astype(int)
    return d


# ---- pairing ----------------------------------------------------------------------------------------------------------------
def pair(e, s):
    """
    The row of Storm Events for each line of the SPC list, or -1, and how they were paired. Steps go from strict to loose, each
    with what the one before left over; within a step a report is used once, and equal ones are paired in file order.
    """
    partner, how = np.full(len(s), -1), np.full(len(s), "none", object)
    E, S = (pd.DataFrame({"i": np.arange(len(d)), "t": L.minutes(d["b"]).round().astype("int64"), "a": (d["la"] * 100).round(), "o": (d["lo"] * 100).round(), "kt": d["kt"].round(), "f": d["fips"], "y": d["year"]}) for d in (e, s))

    def step(name, on, left=None, right=None, shift=0, single=False):
        """Equal in all of `on`, the n-th with the n-th. single: only where there is exactly one on either side."""
        p = S[(partner < 0) & (True if left is None else left)].dropna(subset=on).assign(t=lambda d: d["t"] + shift)
        q = E[~np.isin(E["i"], partner) & (True if right is None else right)].dropna(subset=on)
        if single:
            p, q = (d[~d.duplicated(on, keep=False)] for d in (p, q))
        p, q = (d.assign(n=d.groupby(on).cumcount()) for d in (p, q))
        m = p.merge(q, on=[*on, "n"], suffixes=("", "_e"))
        partner[m["i"]], how[m["i"]] = m["i_e"], name
    E["s"], S["s"] = E["f"] // 1000, S["f"] // 1000
    in_county, nowhere = S["f"] % 1000 > 0, E["a"].isna()
    step("same entry", ["t", "a", "o", "kt"])
    step("same time, county and speed", ["t", "f", "kt"], left=in_county, right=nowhere)
    for shift in (60, -60, 120, -120):                              # whole hours: one of the two lists has the wrong zone
        step("whole hours apart", ["a", "o", "kt", "t"], shift=shift)
        step("whole hours apart", ["f", "kt", "t"], left=in_county, right=nowhere, shift=shift)
    step("same time and place", ["t", "a", "o"])
    step("same time, county and speed", ["t", "f", "kt"], left=in_county)
    for shift in (60, -60, 120, -120):
        step("whole hours apart", ["f", "kt", "t"], left=in_county, shift=shift)
    step("same time and county", ["t", "f"], left=in_county)
    step("same time, state and speed", ["t", "s", "kt"], single=True)
    # What is left: the nearest one within 10 minutes and 10 km.
    p, q = S[partner < 0].dropna(subset=["a"]), E[~np.isin(E["i"], partner)].dropna(subset=["a"])
    near = []
    for k in (-1, 0, 1):
        m = p.assign(z=p["t"] // 10 + k).merge(q.assign(z=q["t"] // 10), on="z", suffixes=("", "_e"))
        d = L.km(m["a"] / 100, m["o"] / 100, m["a_e"] / 100, m["o_e"] / 100)
        ok = (d <= 10) & ((m["t"] - m["t_e"]).abs() <= 10)
        near.append(m[ok].assign(cost=d[ok] + (m["t"] - m["t_e"]).abs()[ok] + 5 * (m["kt"] != m["kt_e"])[ok]))
    used = set()
    for w in pd.concat(near).sort_values("cost", kind="stable").itertuples():
        if partner[w.i] < 0 and w.i_e not in used:
            partner[w.i], how[w.i] = w.i_e, "near in time and place"
            used.add(w.i_e)
    return partner, how


# ---- what is known besides the two lists ------------------------------------------------------------------------------------
GROUP = {                                                            # who reported, in few groups; the words of the source stay in the column reporter
    "instrument network": ["mesonet", "asos", "awos", "awos,asos,mesonet,etc", "raws", "awss", "arpt equip(awos,asos)", "c-man station", "buoy", "coastal observing station", "wlon", "snotel", "river/stream gage", "coop station"],
    "weather service": ["nws storm survey", "nws employee", "nws employee(off duty)", "official nws obs.", "official nws observations"],
    "trained observer": ["trained spotter", "amateur radio", "storm chaser", "coop observer", "cocorahs", "meteorologist(non nws)", "airplane pilot", "mariner"],
    "official": ["law enforcement", "emergency manager", "911 call center", "state official", "fire department/rescue", "fire dept/rescue squad", "department of highways", "dept of highways", "county official", "park/forest service", "other federal agency", "post office", "govt official", "local official", "utility company", "tribal official", "coast guard", "lifeguard"],
    "public or media": ["public", "general public", "broadcast media", "newspaper", "social media", "insurance company", "shave project", "drought monitor"]}


def near_tornado(d, km=10, minutes=15):
    """
    The nearest tornado whose track passes within `km` of the report, while it was on the ground give or take `minutes`.
    A gust there may be the tornado, the rear-flank downdraft or the gust front: a report alone cannot tell.
    """
    t = pd.read_parquet(DATASETS / "us-tornado" / "data" / "tornadoes.parquet", columns=["tornado_id", "begin_utc", "end_utc", "begin_lat", "begin_lon", "end_lat", "end_lon"])
    b = L.minutes(t["begin_utc"])
    f = np.maximum(L.minutes(t["end_utc"]), b)
    f = np.where(np.isnan(f), b, f)
    la, lo = t["begin_lat"].to_numpy(), t["begin_lon"].to_numpy()
    lb, lp = t["end_lat"].fillna(t["begin_lat"]).to_numpy(), t["end_lon"].fillna(t["begin_lon"]).to_numpy()
    hours = pd.DataFrame([(h, i) for i, (x, y) in enumerate(zip(b, f)) for h in range(int((x - minutes) // 60), int((y + minutes) // 60) + 1)], columns=["h", "i"])
    r = pd.DataFrame({"j": np.arange(len(d)), "m": L.minutes(d["begin_utc"]), "a": d["lat"], "o": d["lon"]}).dropna()
    m = r.assign(h=(r["m"] // 60).astype(int)).merge(hours, on="h")
    i = m["i"].to_numpy()
    m = m[(m["m"] >= b[i] - minutes) & (m["m"] <= f[i] + minutes) & ((m["a"] - la[i]).abs() < 3) & ((m["o"] - lo[i]).abs() < 4)]
    i, c = m["i"].to_numpy(), np.cos(np.radians(m["a"].to_numpy()))
    px, py = (m["o"].to_numpy() - lo[i]) * c * 111.195, (m["a"].to_numpy() - la[i]) * 111.195
    qx, qy = (lp[i] - lo[i]) * c * 111.195, (lb[i] - la[i]) * 111.195
    along = np.clip(np.nan_to_num((px * qx + py * qy) / np.where(qx ** 2 + qy ** 2 > 0, qx ** 2 + qy ** 2, 1)), 0, 1)
    m["km"] = np.hypot(px - along * qx, py - along * qy)
    best = m[m["km"] <= km].sort_values("km", kind="stable").drop_duplicates("j").set_index("j")
    return t["tornado_id"].to_numpy()[best["i"]], best["km"], best.index


def near_cyclone(d, km=500):
    """The tropical cyclone of the best tracks whose center was within `km` at that time, between the six-hourly fixes."""
    t = pd.read_csv(files("ibtracs")[0], skiprows=[1], usecols=["SID", "NAME", "SEASON", "ISO_TIME", "LAT", "LON", "TRACK_TYPE", "NATURE"], low_memory=False, keep_default_na=False)
    t["at"] = pd.to_datetime(t["ISO_TIME"])
    t = t[t["at"].between("1955-01-01", "2026-12-31") & t["LAT"].astype(float).between(10, 60) & t["LON"].astype(float).between(-180, -50) & ~t["TRACK_TYPE"].str.startswith("spur")]
    t = t.assign(LAT=t["LAT"].astype(float), LON=t["LON"].astype(float)).sort_values(["SID", "at"])
    sid, at = t["SID"].to_numpy(), L.minutes(t["at"])
    pair = np.flatnonzero((sid[1:] == sid[:-1]) & (np.diff(at) <= 360))
    hours = pd.DataFrame([(h, i) for i in pair for h in range(int(at[i] // 60), int(at[i + 1] // 60) + 1)], columns=["h", "i"])
    r = pd.DataFrame({"j": np.arange(len(d)), "m": L.minutes(d["begin_utc"]), "a": d["lat"], "o": d["lon"]}).dropna()
    m = r.assign(h=(r["m"] // 60).astype(int)).merge(hours, on="h")
    i = m["i"].to_numpy()
    w = ((m["m"].to_numpy() - at[i]) / (at[i + 1] - at[i])).clip(0, 1)
    la, lo = (v[i] + w * (v[i + 1] - v[i]) for v in (t["LAT"].to_numpy(), t["LON"].to_numpy()))
    m["km"] = L.km(m["a"].to_numpy(), m["o"].to_numpy(), la, lo)
    best = m[m["km"] <= km].sort_values("km", kind="stable").drop_duplicates("j").set_index("j")
    name = (t["NAME"].str.title() + " " + t["SEASON"].astype(str)).to_numpy()
    return sid[best["i"]], name[best["i"]], best["km"], best.index


def typed_in_mph(text, kt):
    """
    The text has the number of the field, but in miles per hour, and no other number that would fit the field in knots. Then the
    field is wrong: 60 mph are 52 knots. Only from 58 on, where the gust is severe either way; the 50 knots of many fields can be
    a default that has nothing to do with the 50 mph of the text.
    """
    out = np.zeros(len(text), bool)
    for i in np.flatnonzero((kt >= 57.5) & text.str.contains(r"\d\s*-?\s*(?:mph|m\.p\.h|mile)", case=False, regex=True)):
        said = [int(v) for v in SPEED.findall(text.iloc[i])]
        out[i] = any(abs(v - kt[i]) <= 0.6 for v in said) and not any(abs(v - kt[i] * MPH) <= 3 for v in said) and not KNOTS.search(text.iloc[i])
    return out


# ---- the table --------------------------------------------------------------------------------------------------------------
def build():
    """One row for each report, and the list of changes."""
    from science.us_tornado import CLASS, county_gap, decimals, dollars, zones
    import tornadoes as T
    e, s = storm_events(), spc()
    fixes = []
    # 1992: the clock is that of the other years, Central Standard Time, but all rows say PST, also those of Texas and Ohio.
    old = e["year"].eq(1992) & e["CZ_TIMEZONE"].str.strip().eq("PST")
    fixes.append(pd.DataFrame({"rule": "zone-1992", "record": "event " + e["EVENT_ID"][old], "field": "begin_utc", "original": e["BEGIN_DATE_TIME"][old] + " PST", "corrected": (e["b"][old] - pd.Timedelta(hours=2)).dt.strftime("%Y-%m-%dT%H:%MZ"), "reason": "Labelled PST in all states. Read as Central Standard Time, like the years before, 9,999 in 10,000 agree with the SPC list.", "source": "SPC list"}))
    e.loc[old, "b"] -= pd.Timedelta(hours=2)
    partner, how = pair(e, s)
    has = partner >= 0
    alone = np.setdiff1d(np.arange(len(e)), partner)
    n, row = len(s) + len(alone), np.concatenate([partner, alone])
    line = np.concatenate([np.arange(len(s)), np.full(len(alone), -1)])
    both, in_se, in_spc = (row >= 0) & (line >= 0), row >= 0, line >= 0

    def se(c, empty=None):
        v = pd.Series(e[c].to_numpy()[np.maximum(row, 0)])
        return v.where(in_se, empty)

    def sp(c, empty=None):
        v = pd.Series(s[c].to_numpy()[np.maximum(line, 0)])
        return v.where(in_spc, empty)
    yr = np.where(in_spc, sp("year", 0), se("year", 0)).astype(int)
    d = pd.DataFrame({"report_id": np.where(in_se, "se:" + se("EVENT_ID", "").astype(str), "spc:" + sp("yr", "").astype(str) + ":" + sp("om", "").astype(str))})
    same_om = s.duplicated(["yr", "om"], keep=False).to_numpy()
    d.loc[~in_se & same_om[np.maximum(line, 0)], "report_id"] += ":" + sp("time", "").str.replace(":", "")
    # ---- time
    offset_of, state_offset = {}, {}
    for (code, h), m in zones().most_common():
        offset_of.setdefault(code, h)
        state_offset.setdefault(code // 1000, h)
    fips = np.where(in_se & (se("fips", 0).fillna(0).to_numpy() % 1000 > 0), se("fips", 0).fillna(0), sp("fips", 0).fillna(0)).astype(int)
    fips = np.where(fips > 0, fips, se("fips", 0).fillna(0)).astype(int)
    offset = pd.Series(fips).map(offset_of).fillna(pd.Series(fips // 1000).map(state_offset))
    offset = offset.fillna(pd.Series(se("offset").to_numpy(), dtype="float64")).fillna(-6.0)
    spc_b, se_b = pd.to_datetime(sp("b")), pd.to_datetime(se("b"))
    lonely = in_spc & ~in_se & (yr == 2004) & offset.ne(-6).to_numpy()                       # the list has local time here, see below
    d["begin_utc"] = se_b.where(in_se, spc_b - pd.to_timedelta((offset + 6).where(lonely, 0), unit="h"))
    d["begin_local_standard"], d["utc_offset_standard_h"] = d["begin_utc"] + pd.to_timedelta(offset, unit="h"), offset.astype("Int32")
    gap = (se_b - spc_b).dt.total_seconds() / 60
    own = pd.Series(se("offset").to_numpy(), dtype="float64")                                # the zone that the entry itself names
    zone_2004 = both & (yr == 2004) & gap.round().eq(-(own * 60 + 360)).to_numpy() & own.ne(-6).to_numpy()
    d["time_status"] = np.select([old.to_numpy()[np.maximum(row, 0)] & in_se, zone_2004, lonely, both & (gap.abs() >= 58).to_numpy()], ["zone corrected (1992)", "SPC list corrected (2004)", "zone inferred (2004)", "lists differ by hours"], "as listed")
    d["spc_begin_utc"], d["storm_events_begin_utc"], d["begin_difference_min"] = spc_b, se_b, gap
    for k, why in ((zone_2004, "In 2004 the SPC list has local standard time as if it were Central time. Of 37 airports with a coded peak wind, 33 agree with Storm Events within 10 minutes and none with the list."), (lonely, "As for the other reports of 2004 outside Central time; no Storm Events entry to compare with.")):
        fixes.append(pd.DataFrame({"rule": "zone-2004", "record": "spc line " + pd.Series(sp("line").to_numpy()[k]).astype(int).astype(str).to_numpy(object), "field": "begin_utc", "original": spc_b[k].dt.strftime("%Y-%m-%dT%H:%MZ"), "corrected": d["begin_utc"][k].dt.strftime("%Y-%m-%dT%H:%MZ"), "reason": why, "source": "Storm Events" if k is zone_2004 else ""}))
    # ---- place: the position that lies nearer to the county it is said to be in
    d["state_fips"], d["county_fips"] = fips // 1000, pd.array(np.where(fips % 1000 > 0, fips, 0), "Int32")
    d.loc[d["county_fips"] == 0, "county_fips"] = pd.NA
    here = [(pd.to_numeric(f("la"), errors="coerce").to_numpy("f8"), pd.to_numeric(f("lo"), errors="coerce").to_numpy("f8")) for f in (se, sp)]
    far = [county_gap(a, o, d["county_fips"].to_numpy("f8", na_value=np.nan)) for a, o in here]
    use_spc = np.isnan(here[0][0]) | (~np.isnan(here[1][0]) & (far[0] > 5) & (far[1] < far[0] - 1))
    d["lat"], d["lon"] = (np.where(use_spc, here[1][k], here[0][k]) for k in (0, 1))
    d["position_source"] = np.where(np.isnan(d["lat"]), "", np.where(use_spc, "SPC", "Storm Events"))
    d["county_gap_km"] = np.where(use_spc, far[1], far[0])
    text_la, text_lo = (np.where(use_spc, sp(a, "").astype(str), se(b, "").astype(str)) for a, b in (("slat", "BEGIN_LAT"), ("slon", "BEGIN_LON")))
    d["position_decimals"] = np.maximum(decimals(pd.Series(text_la)), decimals(pd.Series(text_lo))).astype("Int32")
    d.loc[d["lat"].isna(), "position_decimals"] = pd.NA
    lost = (in_se & se("lost", False).astype(bool)) | (in_spc & sp("lost", False).astype(bool))
    fixes.append(pd.DataFrame({"rule": "no-place", "record": d["report_id"][lost], "field": "position", "original": np.where(in_spc, sp("slat", "").astype(str) + ", " + sp("slon", "").astype(str), se("BEGIN_LAT", "").astype(str) + ", " + se("BEGIN_LON", "").astype(str))[lost], "corrected": np.where(d["lat"].notna(), d["lat"].astype(str) + ", " + d["lon"].astype(str), "")[lost], "reason": "Zero, or outside the United States.", "source": ""}))
    county = T.Counties()
    d["state"] = [county.state.get(int(c), "") for c in d["state_fips"]]
    called = {c: county(int(c) // 1000, int(c) % 1000) for c in d["county_fips"].dropna().unique()}
    d["county"] = d["county_fips"].map(called).fillna("")
    d["place"] = se("BEGIN_LOCATION", "").fillna("").str.strip()
    # ---- speed
    a, b = (pd.to_numeric(f("kt"), errors="coerce").replace(0, np.nan).to_numpy("f8") for f in (se, sp))
    kind = se("MAGNITUDE_TYPE", "").fillna("").str.strip().replace("", np.nan).fillna(sp("mt", "").fillna("").str.strip()).map(KIND).fillna("not stated")
    cut = np.isin(yr, (1993, 1994, 1995)) & (a < 40) & (b >= 50)                              # 7 for 87, 2 for 52: digits are missing
    best = np.where(cut | np.isnan(a), b, a)
    text = se("EVENT_NARRATIVE", "").fillna("")
    slip = typed_in_mph(text, np.nan_to_num(best))
    d["speed_kt"] = np.where(slip, best / MPH, best)
    d["speed_mph"] = d["speed_kt"] * MPH
    d["speed_kind"] = np.where(np.isnan(best), "no speed", kind)
    d["speed_status"] = np.select([np.isnan(best), slip, cut, (np.abs(a - b) > 0.6)], ["no speed", "typed in mph, corrected", "digit missing, SPC list used", "lists differ"], "as listed")
    d["storm_events_speed_kt"], d["spc_speed_kt"] = a, b
    for k, rule, old_, why, source in ((slip, "mph-as-knots", best, "The text names this number in miles per hour, and none that would fit it in knots.", "text of Storm Events"), (cut, "speed-1995", a, "Storm Events has one digit, the SPC list a severe speed.", "SPC list")):
        fixes.append(pd.DataFrame({"rule": rule, "record": d["report_id"][k], "field": "speed_kt", "original": old_[k].astype(str), "corrected": d["speed_kt"][k].round(2).astype(str), "reason": why, "source": source}))
    # ---- who, losses
    d["reporter"] = se("SOURCE", "").fillna("").str.strip().str.lower()
    d["reporter_group"] = d["reporter"].map({w: g for g, q in GROUP.items() for w in q}).fillna("not stated")
    number = lambda v: pd.to_numeric(v, errors="coerce").astype("Int32")
    for name, x, y in (("deaths_direct", "DEATHS_DIRECT", "fat"), ("injuries_direct", "INJURIES_DIRECT", "inj")):
        p, q = number(se(x)), number(sp(y))
        d[name] = np.maximum(p.fillna(0), q.fillna(0)).astype("Int32")
        d["spc_" + name.split("_")[0]], d["storm_events_" + name.split("_")[0]] = q, p
    d["deaths_indirect"], d["injuries_indirect"] = number(se("DEATHS_INDIRECT")), number(se("INJURIES_INDIRECT"))
    usd, loss = pd.to_numeric(se("DAMAGE_PROPERTY", "").fillna("").map(dollars), errors="coerce").to_numpy("f8"), pd.to_numeric(sp("loss"), errors="coerce").to_numpy("f8")
    listed = loss * np.where(yr < 2007, 1e6, 1)
    recent = yr >= 1996
    d["damage_usd"] = np.where(recent, np.where(np.isnan(usd) & (listed > 0), listed, usd), np.nan)
    limits = np.array([CLASS.get(int(v), (np.nan, np.nan)) if v == v else (np.nan, np.nan) for v in np.where(recent, np.nan, loss)], dtype=float)
    d["damage_low_usd"], d["damage_high_usd"] = np.where(recent, d["damage_usd"], limits[:, 0]), np.where(recent, d["damage_usd"], limits[:, 1])
    d["damage_status"] = np.select([d["damage_usd"] > 0, d["damage_usd"] == 0, ~np.isnan(limits[:, 0])], ["stated", "stated zero", "class"], "not recorded")
    d["crop_damage_usd"] = np.where(recent, pd.to_numeric(se("DAMAGE_CROPS", "").fillna("").map(dollars), errors="coerce"), np.nan)
    # ---- what else was there
    for c in ("tornado_id", "cyclone_id", "cyclone"):
        d[c] = ""
    d["tornado_km"], d["cyclone_km"] = np.nan, np.nan
    who, how_far, j = near_tornado(d)
    d.loc[j, "tornado_id"], d.loc[j, "tornado_km"] = who, how_far
    sid, name, how_far, j = near_cyclone(d)
    d.loc[j, "cyclone_id"], d.loc[j, "cyclone"], d.loc[j, "cyclone_km"] = sid, name, how_far
    # ---- where it comes from
    d["join"] = np.where(both, pd.Series(np.concatenate([how, np.full(len(alone), "")])), np.where(in_se, "only Storm Events", "only SPC"))
    d["event_id"], d["episode_id"] = (pd.to_numeric(se(c), errors="coerce").astype("Int64") for c in ("EVENT_ID", "EPISODE_ID"))
    d["spc_line"], d["spc_number"] = pd.to_numeric(sp("line")).astype("Int64"), sp("om", "").astype(str)
    d["website_day"] = (d["begin_utc"] - pd.Timedelta(hours=12)).dt.strftime("%Y%m%d")
    twin = d[["begin_utc", "lat", "lon", "speed_kt"]].round(3)
    d["repeats"] = (twin.duplicated(keep="first") & d["lat"].notna()).to_numpy()
    f = {"T1": d["time_status"].str.contains("corrected"), "T2": d["time_status"].eq("zone inferred (2004)"), "T3": d["time_status"].eq("lists differ by hours"),
         "P1": d["lat"].isna(), "P2": d["position_decimals"].le(1), "P3": d["county_gap_km"].gt(5),
         "V1": d["speed_kind"].eq("no speed"), "V2": d["speed_kind"].eq("not stated"), "V3": d["speed_kt"].isin([50, 52]) & ~d["speed_kind"].str.startswith("measured"), "V4": d["speed_kt"].gt(100), "V5": slip, "V6": d["speed_status"].eq("lists differ"), "V7": d["speed_kind"].str.contains("sustained"),
         "H1": both & (d["spc_deaths"].fillna(0).ne(d["storm_events_deaths"].fillna(0)) | d["spc_injuries"].fillna(0).ne(d["storm_events_injuries"].fillna(0))),
         "D1": d["damage_status"].eq("class"), "D2": d["damage_status"].eq("not recorded"), "J1": d["join"].eq("only SPC"), "J2": d["join"].eq("only Storm Events") & (yr <= 2025),
         "J3": d["join"].isin(["same time, state and speed", "near in time and place", "same time and county"]), "R1": d["repeats"], "N1": d["tornado_km"].le(5), "N2": d["cyclone_id"].ne(""), "N3": text.str.contains("tornado", case=False, regex=False)}
    codes, q = np.array(list(f)), np.column_stack([np.asarray(v, bool) if not hasattr(v, "fillna") else np.asarray(v.fillna(False), bool) for v in f.values()])
    d["flags"] = [" ".join(codes[v]) for v in q]
    d = d.iloc[np.lexsort((d["report_id"], d["begin_utc"]))].reset_index(drop=True)
    return d, pd.concat(fixes, ignore_index=True), e, {k: int(v) for k, v in zip(codes, q.sum(0))}


ORDER = ["report_id", "begin_utc", "begin_local_standard", "utc_offset_standard_h", "time_status", "state", "state_fips", "county", "county_fips", "place", "lat", "lon", "position_source", "position_decimals", "county_gap_km",
         "speed_kt", "speed_mph", "speed_kind", "speed_status", "reporter", "reporter_group", "deaths_direct", "injuries_direct", "deaths_indirect", "injuries_indirect", "damage_usd", "damage_low_usd", "damage_high_usd", "damage_status", "crop_damage_usd",
         "tornado_id", "tornado_km", "cyclone_id", "cyclone", "cyclone_km", "flags", "repeats", "join", "event_id", "episode_id", "spc_line", "spc_number", "spc_begin_utc", "storm_events_begin_utc", "begin_difference_min", "storm_events_speed_kt", "spc_speed_kt",
         "spc_deaths", "storm_events_deaths", "spc_injuries", "storm_events_injuries", "website_day"]


def main():
    d, fixes, e, counted = build()
    OUT.mkdir(parents=True, exist_ok=True)
    assert set(d) == set(ORDER), set(d) ^ set(ORDER)
    words = e.loc[e["EVENT_NARRATIVE"].ne(""), ["EVENT_ID", "EVENT_NARRATIVE"]]
    tables = {"reports": d[ORDER], "corrections": fixes, "narratives": pd.DataFrame({"event_id": pd.to_numeric(words["EVENT_ID"]), "event_narrative": words["EVENT_NARRATIVE"]})}
    for name, t in tables.items():
        t = t.copy()
        for c in t:
            if str(t[c].dtype).startswith("datetime64"):
                t[c] = t[c].astype("datetime64[ms]")
        t.to_parquet(OUT / f"{name}.parquet", index=False, compression="snappy", row_group_size=50000)
        print(f"{name:12s} {len(t):7d} rows {len(t.columns):3d} columns {(OUT / f'{name}.parquet').stat().st_size / 1e6:6.2f} MB")
    (OUT.parent / "counts.json").write_text(json.dumps({"version": VERSION, "reports": len(d), "flags": counted, "corrections": fixes["rule"].value_counts().to_dict(), "joins": d["join"].value_counts().to_dict()}, indent=1))
    print("flags", counted)
    print("corrections", fixes["rule"].value_counts().to_dict())


if __name__ == "__main__":
    main()
