"""
Thunderstorm winds since 1955: every report, the days they came on, and the strongest measured gusts.

    python pipeline/storm_events.py    # first
    python science/us_wind.py          # the reports with their corrections
    python pipeline/winds.py

Writes data/storm-winds.json (one entry per day with reports) and data/storm-winds/<year>.json.
A day runs from 12 to 12 UTC, as at the Storm Prediction Center (SPC). Only reports of the SPC list are counted, so the numbers
can be compared with the SPC; the times, places and speeds are the corrected ones of datasets/us-thunderstorm-wind.
"""
import csv
from collections import Counter

import numpy as np
import pandas as pd

from common import CURATED, RAW, ROOT
from record import cut, save
from tornado_link import utc_offset
from tornadoes import clean

KT = 1.150779
CLASS = [58, 75, 90, 105]                       # mph; the first is the limit of "severe", 75 mph that of "significant"
SET = ROOT / "datasets" / "us-thunderstorm-wind" / "data"


def reports():
    """The reports of the SPC list. The gust inside the tornado of El Reno (24 May 2011) is left out: it was no thunderstorm wind."""
    d = pd.read_parquet(SET / "reports.parquet")
    d = d[d["spc_line"].notna() & d["lon"].lt(0)].sort_values("spc_line").reset_index(drop=True)
    d["st"] = d["state_fips"].map({int(q["fips"]): q["st"] for q in csv.DictReader(open(CURATED / "states.csv", encoding="utf-8"))})
    assert d["st"].notna().all()
    words = pd.read_parquet(SET / "narratives.parquet").set_index("event_id")["event_narrative"]
    d["measured"] = d["speed_kind"].str.startswith("measured")
    d["text"] = np.where(d["measured"], d["event_id"].map(words).fillna(""), "")
    inside = d["text"].str.contains(r"EF-?[2-5] tornado", case=False) & d["measured"] & (d["speed_kt"] >= 100)
    print(len(d), "reports,", int(d["measured"].sum()), "measured,", int((d["measured"] & d["speed_status"].eq("typed in mph, corrected")).sum()), "of them typed in mph,", int(inside.sum()), "inside a tornado")
    d = d[~inside]
    return pd.DataFrame({"b": d["begin_utc"], "st": d["st"], "kt": d["speed_kt"].fillna(0), "measured": d["measured"], "inj": d["injuries_direct"], "fat": d["deaths_direct"], "usd": d["damage_usd"].fillna(0), "slat": d["lat"], "slon": d["lon"], "text": d["text"]}).reset_index(drop=True)


def texts():
    """Storm Events rows of thunderstorm wind, for the words behind a gust and the story of the day."""
    r = pd.read_parquet(RAW / "events_wind.parquet")
    r = r[r["EVENT_TYPE"] == "Thunderstorm Wind"].copy()
    r["b"] = pd.to_datetime(r["BEGIN_DATE_TIME"], format="%d-%b-%y %H:%M:%S") - pd.to_timedelta(r["CZ_TIMEZONE"].str.strip().map(utc_offset), unit="h")
    r["la"], r["lo"] = pd.to_numeric(r["BEGIN_LAT"], errors="coerce"), pd.to_numeric(r["BEGIN_LON"], errors="coerce")
    return r


def main():
    r, d = texts(), reports()
    noon = pd.Timedelta(hours=12)
    d["day"], r["day"] = (d["b"] - noon).dt.floor("D"), (r["b"] - noon).dt.floor("D")
    d = d.sort_values("b", kind="stable").reset_index(drop=True)
    d["mph"] = d["kt"] * KT
    d["k"] = np.searchsorted(CLASS, d["mph"].round(), "right")
    names = {q["date"]: q["name"] for q in csv.DictReader(open(CURATED / "wind_days.csv", encoding="utf-8"))}
    story = r[r["EPISODE_NARRATIVE"] != ""].groupby("day").indices
    told = r[r["EPISODE_NARRATIVE"] != ""]
    state = {q["st"]: q["name"] for q in csv.DictReader(open(CURATED / "states.csv", encoding="utf-8"))}
    # Plain arrays: there are 15,800 days, and a pandas step on each of them takes longer than the whole work.
    kt, mph, k, measured, fat, inj, usd, la, lo, text = (d[c].to_numpy() for c in ("kt", "mph", "k", "measured", "fat", "inj", "usd", "slat", "slon", "text"))
    st, hit = d["st"].tolist(), measured & (kt >= 50)
    minute = ((d["b"] - d["day"] - noon).dt.total_seconds() // 60).astype(int)
    flat = np.column_stack([minute, np.round(la * 100), np.round(lo * 100), np.round(mph), np.where(measured, 2, kt > 0)]).astype(int).tolist()
    first = np.flatnonzero(d["day"].ne(d["day"].shift()).to_numpy())
    events, extra = [], {"count": [], "strong": [], "gust": []}
    for a, b in zip(first, [*first[1:], len(d)]):
        day, g = d["day"].iloc[a], np.arange(a, b)
        stamp, sure = day.strftime("%Y%m%d"), g[hit[a:b]]
        best = sure[np.argmax(kt[sure])] if len(sure) else None
        at = best if best is not None else g[np.argmax(kt[a:b])]
        page = {"r": flat[a:b]}
        hurt = [[int(i - a), int(fat[i]), int(inj[i])] for i in g[(fat[a:b] > 0) | (inj[a:b] > 0)]]
        if hurt:
            page["hurt"] = hurt
        top = [i for i in g[measured[a:b] & (kt[a:b] >= 65)] if text[i]]
        if top:
            page["say"] = [[round(mph[i]), state.get(st[i], st[i]), round(la[i], 2), round(lo[i], 2), cut(clean(text[i]), 420)] for i in sorted(top, key=lambda i: -kt[i])[:6]]
        lost = fat[a:b].sum(), usd[a:b].sum()
        if day in story and (b - a >= 60 or lost[0] or lost[1] >= 1e7 or stamp in names):
            e = told.iloc[story[day]].groupby("EPISODE_ID").agg(n=("EVENT_ID", "size"), text=("EPISODE_NARRATIVE", "first"), wfo=("WFO", "first"), st=("STATE", "first")).nlargest(5, "n")
            page["text"] = [[q.st.title(), q.wfo.strip(), cut(clean(q.text), 1500)] for q in e.itertuples()]
        events.append({"id": stamp, "t": day + noon, "end": day + noon + pd.Timedelta(days=1), "a": la[at], "o": lo[at], "k": int(k[a:b].max()), "v": round(mph[best]) if best is not None else None,
                       "s": [state.get(p, p) for p, _ in Counter(st[a:b]).most_common()], "dead": int(lost[0]), "hurt": int(inj[a:b].sum()), "usd": float(lost[1]), "name": names.get(stamp, ""), "page": page})
        extra["count"].append(int(b - a)); extra["strong"].append(int((k[a:b] >= 2).sum())); extra["gust"].append(len(sure))
    tally = {int(y): np.bincount(q, minlength=5).tolist() for y, q in d.groupby(d["day"].dt.year)["k"]}
    save("storm-winds", events, "Storm Prediction Center wind reports and NOAA Storm Events", d["b"].max(), tally=tally, reports=len(d), **extra)
    print(d[d["measured"]].nlargest(8, "mph")[["b", "st", "mph"]].round(0).to_string(index=False))


if __name__ == "__main__":
    main()
