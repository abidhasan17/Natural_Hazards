"""
Thunderstorm winds since 1955: every report, the days they came on, and the strongest measured gusts.

    python pipeline/storm_events.py    # first
    python pipeline/winds.py

Writes data/storm-winds.json (one entry per day with reports) and data/storm-winds/<year>.json.
A day runs from 12 to 12 UTC, as at the Storm Prediction Center (SPC).
"""
import csv
import io
import re
import zipfile

import numpy as np
import pandas as pd

from common import CURATED, RAW, download
from record import cut, save
from tornado_link import utc_offset
from tornadoes import clean

SPC = "https://www.spc.noaa.gov/wcm/data/1955-2025_wind.csv.zip"
KT = 1.15078
CLASS = [58, 75, 90, 105]                       # mph; the first is the limit of "severe", 75 mph that of "significant"
SPEED = re.compile(r"(\d{2,3})\s*(?:-\s*)?(?:mph|miles (?:per|an) hour)", re.I)


def reports():
    z = zipfile.ZipFile(io.BytesIO(open(download(SPC, RAW / "spc_wind.zip"), "rb").read()))
    d = pd.read_csv(io.BytesIO(z.read(z.namelist()[0])), low_memory=False)
    shift = pd.to_timedelta(d["tz"].map({6: 7, 9: 0}).fillna(6), unit="h")
    d["b"] = pd.to_datetime(d["date"] + " " + d["time"], errors="coerce") + shift
    d["kt"] = pd.to_numeric(d["mag"], errors="coerce").fillna(0)
    d["measured"] = d["mt"].isin(["MG", "MS"])
    d["usd"] = np.where(d["yr"] < 1996, 0, d["loss"] * np.where(d["yr"] < 2007, 1e6, 1))
    d = d[d["b"].notna() & d["slat"].between(15, 72) & d["slon"].between(-180, -60)]
    return d[["b", "st", "kt", "measured", "inj", "fat", "usd", "slat", "slon"]].reset_index(drop=True)


def texts():
    """Storm Events rows of thunderstorm wind, for the words behind a gust and the story of the day."""
    r = pd.read_parquet(RAW / "events_wind.parquet")
    r = r[r["EVENT_TYPE"] == "Thunderstorm Wind"].copy()
    r["b"] = pd.to_datetime(r["BEGIN_DATE_TIME"], format="%d-%b-%y %H:%M:%S") - pd.to_timedelta(r["CZ_TIMEZONE"].str.strip().map(utc_offset), unit="h")
    r["la"], r["lo"] = pd.to_numeric(r["BEGIN_LAT"], errors="coerce"), pd.to_numeric(r["BEGIN_LON"], errors="coerce")
    return r


def mend_units(d, r):
    """
    Some measured gusts are miles per hour typed in as knots (126 in Iowa on 10 August 2020). Where the text of
    a gust names the same number in mph, and no number that would fit it in knots, the text is right.
    """
    m = d[d["measured"] & (d["kt"] >= 50) & (d["b"] >= "2006")].reset_index()
    q = r[r["MAGNITUDE_TYPE"] == "MG"]
    key = lambda f, a, o: f["b"].dt.strftime("%Y%m%d%H%M") + (f[a] * 100).round().astype("Int64").astype(str) + (f[o] * 100).round().astype("Int64").astype(str)
    said = q.assign(key=key(q, "la", "lo")).groupby("key")["EVENT_NARRATIVE"].first()
    m["text"] = key(m, "slat", "slon").map(said).fillna("")
    speeds = m["text"].map(lambda t: [int(v) for v in SPEED.findall(t)])
    slip = np.array([any(abs(v - k) <= 1 for v in s) and not any(abs(v - k * KT) <= 3 for v in s) for s, k in zip(speeds, m["kt"])])
    # The strongest gust of the Oklahoma Mesonet was measured inside the El Reno tornado of 24 May 2011.
    inside = m["text"].str.contains(r"EF-?[2-5] tornado", case=False) & (m["kt"] >= 100)
    d["text"] = ""
    d.loc[m["index"], "text"] = m["text"].to_numpy()
    d.loc[m["index"][slip & ~inside], "kt"] = (m["kt"][slip & ~inside] / KT).to_numpy()
    print(len(m), "measured gusts,", int((m["text"] != "").sum()), "with a text,", int(np.sum(slip & ~inside)), "typed in mph,", int(inside.sum()), "inside a tornado")
    return d.drop(index=m["index"][inside])


def main():
    r = texts()
    d = mend_units(reports(), r)
    d["mph"] = d["kt"] * KT
    d["k"] = np.searchsorted(CLASS, d["mph"].round(), "right")
    noon = pd.Timedelta(hours=12)
    d["day"], r["day"] = (d["b"] - noon).dt.floor("D"), (r["b"] - noon).dt.floor("D")
    names = {q["date"]: q["name"] for q in csv.DictReader(open(CURATED / "wind_days.csv", encoding="utf-8"))}
    story = dict(list(r[r["EPISODE_NARRATIVE"] != ""].groupby("day")))
    state = {q["st"]: q["name"] for q in csv.DictReader(open(CURATED / "states.csv", encoding="utf-8"))}
    events, extra = [], {"count": [], "strong": [], "gust": []}
    for day, g in d.sort_values("b").groupby("day"):
        stamp, best = day.strftime("%Y%m%d"), g[g["measured"]].nlargest(1, "kt")
        at = best.iloc[0] if len(best) and best.iloc[0]["kt"] >= 50 else g.loc[g["kt"].idxmax()]
        page = {"r": [[int((q.b - day - noon).total_seconds() // 60), round(q.slat * 100), round(q.slon * 100), round(q.mph), 2 if q.measured else 1 if q.kt else 0] for q in g.itertuples()]}
        hurt = [[i, int(a), int(b)] for i, (a, b) in enumerate(zip(g["fat"], g["inj"])) if a or b]
        if hurt:
            page["hurt"] = hurt
        top = g[g["measured"] & (g["text"] != "")].nlargest(6, "kt")
        if len(top) and top["kt"].iloc[0] >= 65:
            page["say"] = [[round(q.mph), state.get(q.st, q.st), round(q.slat, 2), round(q.slon, 2), cut(clean(q.text), 420)] for q in top.itertuples() if q.kt >= 65]
        if day in story and (len(g) >= 60 or g["fat"].sum() or g["usd"].sum() >= 1e7 or stamp in names):
            s = story[day]
            e = s.groupby("EPISODE_ID").agg(n=("EVENT_ID", "size"), text=("EPISODE_NARRATIVE", "first"), wfo=("WFO", "first"), st=("STATE", "first")).nlargest(5, "n")
            page["text"] = [[q.st.title(), q.wfo.strip(), cut(clean(q.text), 1500)] for q in e.itertuples()]
        places = g["st"].value_counts()
        events.append({"id": stamp, "t": day + noon, "end": day + noon + pd.Timedelta(days=1), "a": at["slat"], "o": at["slon"], "k": int(g["k"].max()), "v": round(best["mph"].iloc[0]) if len(best) and best["kt"].iloc[0] >= 50 else None,
                       "s": [state.get(p, p) for p in places.index], "dead": int(g["fat"].sum()), "hurt": int(g["inj"].sum()), "usd": float(g["usd"].sum()), "name": names.get(stamp, ""), "page": page})
        extra["count"].append(len(g)); extra["strong"].append(int((g["k"] >= 2).sum())); extra["gust"].append(int((g["measured"] & (g["kt"] >= 50)).sum()))
    y = d["day"].dt.year
    tally = {int(a): np.bincount(b["k"], minlength=5).tolist() for a, b in d.groupby(y)}
    save("storm-winds", events, "Storm Prediction Center wind reports and NOAA Storm Events", d["b"].max(), tally=tally, reports=len(d), **extra)
    print(d[d["measured"]].nlargest(8, "mph")[["b", "st", "mph"]].round(0).to_string(index=False))


if __name__ == "__main__":
    main()
