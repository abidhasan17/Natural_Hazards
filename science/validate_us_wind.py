"""
Tests the wind reports against what was not used to make them -> validation.json and VALIDATION.md in datasets/us-thunderstorm-wind/

    python science/validate_us_wind.py --airports     # about a minute, loads 350 station files from NOAA; renews review/airports.csv
    python science/validate_us_wind.py                # seconds, uses that file

The independent witness is the airport's own coded report (METAR), which carries the strongest gust since the last one with its
minute: "PK WND 28056/2217" is 56 knots from 280 degrees at 22:17 UTC. It comes from the instrument, without a person between.
"""
import argparse
import io
import json
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
import requests

sys.path[:0] = [str(Path(__file__).resolve().parent.parent), str(Path(__file__).resolve().parent.parent / "pipeline")]
import tornado_link as L                                                                   # noqa: E402
from common import RAW                                                                     # noqa: E402
from science.provenance import DATASETS                                                    # noqa: E402

HOME = DATASETS / "us-thunderstorm-wind"
STATIONS = "https://www.ncei.noaa.gov/pub/data/noaa/isd-history.csv"
HOURLY = "https://noaa-global-hourly-pds.s3.amazonaws.com/{year}/{station}.csv"            # NCEI's Integrated Surface Database, with the coded text
AGENT = {"User-Agent": "natural-hazards-record validation"}


# ---- airports ---------------------------------------------------------------------------------------------------------------
def nearest(d, km):
    """The airport station of the global hourly data nearest to each gust, if it was open that year."""
    path = RAW / "isd" / "isd-history.csv"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(requests.get(STATIONS, headers=AGENT, timeout=90).content)
    s = pd.read_csv(path, dtype=str).dropna(subset=["LAT", "LON", "ICAO"])
    s = s[s["CTRY"].eq("US") & s["WBAN"].ne("99999")]
    la, lo, b, f = s["LAT"].astype(float).to_numpy(), s["LON"].astype(float).to_numpy(), s["BEGIN"].str[:4].astype(int).to_numpy(), s["END"].str[:4].astype(int).to_numpy()
    out = []
    for a, o, y in zip(d["lat"], d["lon"], d["begin_utc"].dt.year):
        k = np.flatnonzero((np.abs(la - a) < 0.2) & (np.abs(lo - o) < 0.25) & (b <= y) & (f >= y))
        gap = L.km(a, o, la[k], lo[k])
        i = int(np.argmin(gap)) if len(k) else -1
        out.append((s["USAF"].iloc[k[i]] + s["WBAN"].iloc[k[i]], s["ICAO"].iloc[k[i]], round(float(gap[i]), 1)) if len(k) and gap[i] <= km else ("", "", np.nan))
    return d.assign(station=[q[0] for q in out], icao=[q[1] for q in out], station_km=[q[2] for q in out])


def peaks(job):
    """All peak winds in a station's coded reports of a year: time in UTC, direction, knots, and the remark itself."""
    year, station = job
    path = RAW / "isd" / f"{year}_{station}.csv"
    if not path.exists():
        r = requests.get(HOURLY.format(year=year, station=station), headers=AGENT, timeout=120)
        w = pd.read_csv(io.BytesIO(r.content), dtype=str, usecols=["DATE", "REM"]).dropna() if r.ok else pd.DataFrame(columns=["DATE", "REM"])
        w[w["REM"].str.contains("PK WND", regex=False)].to_csv(path, index=False)            # the whole file has 8 MB
    d = pd.read_csv(path, dtype=str)
    out = []
    for when, text in zip(pd.to_datetime(d["DATE"]), d["REM"]):
        m = re.search(r"PK WND (\d{3})(\d{2,3})/(\d{2})?(\d{2})\b", text)
        if not m:
            continue
        at = when.replace(minute=int(m[4]), hour=int(m[3]) if m[3] else when.hour) if int(m[4]) < 60 and (not m[3] or int(m[3]) < 24) else None
        if at is None:
            continue
        if at > when:                                                 # before the full hour, or before midnight
            at -= pd.Timedelta(days=1) if m[3] else pd.Timedelta(hours=1)
        out.append((at, int(m[1]), int(m[2]), m[0]))
    return pd.DataFrame(out, columns=["at", "deg", "kt", "remark"]).assign(station=station, year=year)


def airports(d):
    """Two samples: airport gusts of 2004 whose time was corrected, and 300 station-years drawn by chance from all ASOS gusts."""
    a = d[d["speed_kind"].eq("measured gust") & d["lat"].notna()]
    early = a[a["begin_utc"].dt.year.eq(2004) & a["time_status"].eq("SPC list corrected (2004)") & a["reporter"].str.contains("asos|awos|official nws")]
    early = nearest(early, 12).assign(sample="2004")
    asos = nearest(a[a["reporter"].eq("asos")], 5)
    asos = asos[asos["station"] != ""].assign(year=lambda q: q["begin_utc"].dt.year)
    drawn = asos[["year", "station"]].drop_duplicates().sort_values(["year", "station"]).sample(300, random_state=20270102)
    q = pd.concat([early[early["station"] != ""].assign(year=2004), asos.merge(drawn, on=["year", "station"]).assign(sample="by chance")], ignore_index=True)
    jobs = sorted({(int(y), s) for y, s in zip(q["year"], q["station"])})
    with ProcessPoolExecutor(8) as pool:
        p = pd.concat([w for w in pool.map(peaks, jobs) if len(w)], ignore_index=True)
    p["at"] = pd.to_datetime(p["at"])
    rows = []
    for t in q.itertuples():
        w = p[(p["station"] == t.station) & (p["year"] == t.year) & ((p["at"] - t.begin_utc).abs() <= pd.Timedelta(hours=4))]
        # the peak of the same strength that is nearest in time; else the strongest within the hour
        same = w[(w["kt"] - t.speed_kt).abs() <= 2]
        hit = same.iloc[[(same["at"] - t.begin_utc).abs().argmin()]] if len(same) else w[(w["at"] - t.begin_utc).abs() <= pd.Timedelta(hours=1)].nlargest(1, "kt")
        h = hit.iloc[0] if len(hit) else None
        rows.append({"sample": t.sample, "report_id": t.report_id, "state": t.state, "place": t.place, "station": t.icao, "station_km": t.station_km, "begin_utc": t.begin_utc, "spc_begin_utc": t.spc_begin_utc, "speed_kt": round(t.speed_kt, 1),
                     "airport_utc": h["at"] if h is not None else pd.NaT, "airport_kt": h["kt"] if h is not None else None, "airport_deg": h["deg"] if h is not None else None, "remark": h["remark"] if h is not None else ""})
    out = pd.DataFrame(rows).sort_values(["sample", "begin_utc"])
    (HOME / "review").mkdir(parents=True, exist_ok=True)
    out.to_csv(HOME / "review" / "airports.csv", index=False, date_format="%Y-%m-%dT%H:%MZ")
    print(len(jobs), "station-years,", len(out), "gusts,", int(out["airport_utc"].notna().sum()), "with a peak wind in the coded report")


# ---- the tests ----------------------------------------------------------------------------------------------------------------
def percent(part, whole):
    return round(100 * float(part) / max(1, int(whole)), 1)


def measure(d):
    """All numbers of the validation."""
    from science import us_wind as W
    year, out = d["begin_utc"].dt.year, {"version": W.VERSION}
    e, s = W.storm_events(), W.spc()
    out["books"] = {"reports": len(d), "spc_lines": len(s), "spc_lines_used_once": bool(d["spc_line"].dropna().is_unique and d["spc_line"].notna().sum() == len(s)),
                    "storm_events_rows": len(e), "storm_events_rows_used_once": bool(d["event_id"].dropna().is_unique and d["event_id"].notna().sum() == len(e))}
    # pairs: the same with a list that is moved by three days finds only false ones
    moved = s.assign(b=s["b"] + pd.Timedelta(days=3))
    old = e["year"].eq(1992) & e["CZ_TIMEZONE"].str.strip().eq("PST")
    false = pd.Series(W.pair(e.assign(b=e["b"].where(~old, e["b"] - pd.Timedelta(hours=2))), moved)[1]).value_counts()
    both = d["spc_line"].notna() & d["event_id"].notna()
    hurt = both & (d["spc_deaths"].fillna(0) + d["spc_injuries"].fillna(0) > 0)
    alike = d["spc_deaths"].eq(d["storm_events_deaths"]) & d["spc_injuries"].eq(d["storm_events_injuries"])
    left, steps = len(s), []
    for name in ("same entry", "same time, county and speed", "whole hours apart", "same time and place", "same time and county", "same time, state and speed", "near in time and place"):
        n = int(d["join"].eq(name).sum())
        # a line that is still free has this chance to find a false partner in this step
        steps.append({"step": name, "pairs": n, "false_expected": round(float(false.get(name, 0)) * left / len(s), 1), "with_casualties": int((hurt & d["join"].eq(name)).sum()), "casualties_agree_percent": percent((hurt & alike & d["join"].eq(name)).sum(), (hurt & d["join"].eq(name)).sum())})
        left -= n
    out["pairs"] = {"steps": steps, "only_spc": int(d["join"].eq("only SPC").sum()), "only_storm_events_until_2025": int((d["join"].eq("only Storm Events") & (year <= 2025)).sum())}
    # airports
    r = pd.read_csv(HOME / "review" / "airports.csv", parse_dates=["begin_utc", "spc_begin_utc", "airport_utc"])
    r = r[r["airport_utc"].notna()]
    late = lambda q, c: (q["airport_utc"] - q[c]).dt.total_seconds().abs() <= 600
    same = (r["airport_kt"] - r["speed_kt"]).abs() <= 2
    a, c = r[r["sample"].eq("2004") & same], r[r["sample"].eq("by chance")]
    out["airports"] = {"clock_2004": {"gusts": len(a), "storm_events_within_10_min": int(late(a, "begin_utc").sum()), "spc_within_10_min": int(late(a, "spc_begin_utc").sum())},
                       "by_chance": {"with_remark": len(c), "same_speed": int(same[c.index].sum()), "same_speed_percent": percent(same[c.index].sum(), len(c)), "same_time": int(late(c, "begin_utc").sum()), "same_time_percent": percent(late(c, "begin_utc").sum(), len(c)), "like_mph_typed_as_knots": int((c["speed_kt"] / c["airport_kt"]).between(1.12, 1.18).sum())}}
    # speeds: what people estimate, and what instruments show
    mph, kind, m = d["speed_mph"].round(), d["speed_kind"], {}
    for k in ("measured gust", "estimated gust"):
        q, v = kind.eq(k) & (year >= 2006) & d["speed_kt"].ge(50), None
        v = mph[q]
        m[k] = {"reports": int(q.sum()), "fifty_or_52_knots_percent": percent(d.loc[q, "speed_kt"].isin([50, 52]).sum(), q.sum()), "mph_ends_in_0_or_5_percent": percent((v % 5 == 0).sum(), q.sum()), "median_mph": float(v.median()), "reach_75_mph_percent": percent((v >= 75).sum(), q.sum())}
    out["speeds"] = m
    eras = pd.cut(year, [1954, 1992, 1995, 2006, 2026], labels=["1955 to 1992", "1993 to 1995", "1996 to 2006", "2007 to 2026"])
    g = d["county_gap_km"]
    out["county_position"] = {str(k): {"reports": int(q.notna().sum()), "inside_percent": percent((q == 0).sum(), q.notna().sum()), "within_2_km_percent": percent((q <= 2).sum(), q.notna().sum()), "more_than_50_km": int((q > 50).sum())} for k, q in g.groupby(eras, observed=True)}
    out["corrections"] = {k: int(v) for k, v in pd.read_parquet(HOME / "data" / "corrections.parquet")["rule"].value_counts().items()}
    out["near"] = {"within_5_km_of_a_tornado": int(d["tornado_km"].le(5).sum()), "measured_among_them": int((d["tornado_km"].le(5) & kind.eq("measured gust")).sum()), "within_500_km_of_a_cyclone": int(d["cyclone_id"].ne("").sum())}
    return out


def write(v):
    """VALIDATION.md, made from the numbers."""
    row = lambda *c: "| " + " | ".join(f"{x:,}" if isinstance(x, int) else str(x) for x in c) + " |"
    a, c, b = v["airports"]["clock_2004"], v["airports"]["by_chance"], v["books"]
    m, e = v["speeds"]["measured gust"], v["speeds"]["estimated gust"]
    text = f"""# Validation

Made by `science/validate_us_wind.py`, version {v['version']}. Every number can be made again with that script.

## The books balance

Each of the {b['spc_lines']:,} lines of the SPC list and each of the {b['storm_events_rows']:,} thunderstorm wind rows of Storm Events is used exactly once, and nothing is left over: {b['reports']:,} reports.

## Are the pairs right?

Both lists hold mostly the same reports, so they were paired step by step, from strict to loose. Two tests: the same pairing with the SPC list moved by three days can find only false pairs, which tells how many false ones to expect. And deaths and injuries were not used for the pairing, so they can be compared.

| Step | Pairs | False ones expected | With casualties in the list | Same casualties in both |
|---|---|---|---|---|
{chr(10).join(row(q['step'], q['pairs'], q['false_expected'], q['with_casualties'], f"{q['casualties_agree_percent']}%" if q['with_casualties'] else '') for q in v['pairs']['steps'])}

{v['pairs']['only_spc']:,} lines are only in the SPC list and {v['pairs']['only_storm_events_until_2025']:,} rows until 2025 only in Storm Events, nearly all of 1993 to 2005.

## Is the clock right?

In 2004 the two lists are an hour or two apart outside Central time. Airports know better: their coded reports have the strongest gust with its minute, in UTC. Of {a['gusts']} gusts of the same strength, **{a['storm_events_within_10_min']} agree with Storm Events within 10 minutes and {a['spc_within_10_min'] or 'none'} with the SPC list**. The single pairs are in `review/airports.csv`.

## Are measured gusts right?

From all gusts reported by automated airport stations, 300 station-years were drawn by chance. For {c['with_remark']} gusts the airport's coded report has a peak wind:

- {c['same_speed']} ({c['same_speed_percent']}%) have the same speed, give or take 2 knots
- {c['same_time']} ({c['same_time_percent']}%) have the same time, give or take 10 minutes
- {c['like_mph_typed_as_knots']} look like miles per hour typed in as knots, without a text that would show it. So about 1 in {round(c['with_remark'] / max(1, c['like_mph_typed_as_knots']))} measured gusts is probably 15% too high.

This tests whether numbers were copied correctly. It does not test the instruments, their height or what stands around them. Mesonets, which bring most measured gusts, could not be tested this way.

## Measured and estimated speeds are two different things

Reports of 50 knots and more since 2006:

| | Measured | Estimated |
|---|---|---|
{row('Reports', m['reports'], e['reports'])}
{row('Exactly 50 or 52 knots', f"{m['fifty_or_52_knots_percent']}%", f"{e['fifty_or_52_knots_percent']}%")}
{row('Miles per hour that end in 0 or 5', f"{m['mph_ends_in_0_or_5_percent']}%", f"{e['mph_ends_in_0_or_5_percent']}%")}
{row('Median', f"{m['median_mph']:.0f} mph", f"{e['median_mph']:.0f} mph")}
{row('Reach 75 mph', f"{m['reach_75_mph_percent']}%", f"{e['reach_75_mph_percent']}%")}

By chance 20% would end in 0 or 5. Edwards and others (2018) found the same spikes, and that people overestimate wind. **Use measured gusts for anything about wind speeds.**

## Are the places right?

Is the position inside the county that the report names?

| Years | Reports | Inside | Inside or within 2 km | More than 50 km away |
|---|---|---|---|---|
{chr(10).join(row(k, q['reports'], f"{q['inside_percent']}%", f"{q['within_2_km_percent']}%", q['more_than_50_km']) for k, q in v['county_position'].items())}

## What these tests cannot show

- Whether a report belongs to the strongest wind of a storm. Most wind is not reported by anybody.
- Whether an estimated speed is right.
- The exposure, height and averaging time of the instruments. The sources do not say.
"""
    (HOME / "VALIDATION.md").write_text(text, encoding="utf-8")


if __name__ == "__main__":
    ask = argparse.ArgumentParser()
    ask.add_argument("--airports", action="store_true")
    table = pd.read_parquet(HOME / "data" / "reports.parquet")
    if ask.parse_args().airports:
        airports(table)
    found = measure(table)
    (HOME / "validation.json").write_text(json.dumps(found, indent=1), encoding="utf-8")
    write(found)
    print(json.dumps(found, indent=None)[:3000])
