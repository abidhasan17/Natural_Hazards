"""
The numbers behind the page "In pictures" and the shares on the hazard pages -> data/pictures.json

    python pipeline/pictures.py          # after all the others: it counts in their files. First run reads 600 MB of Storm Events

Deaths, places, hours and months come from NOAA Storm Events since 1996, direct deaths only. The cost is NOAA's list of
billion-dollar disasters. The rest is counted in the site's own record, so a picture can never say something else than a page.
"""
import json
import re
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd
import requests

from common import DATA, RAW, download, write_json
from tornado_events import URL, newest

# What Storm Events calls it, and what people call it.
KIND = {
    "Heat": ["Heat", "Excessive Heat"],
    "Floods and landslides": ["Flash Flood", "Flood", "Coastal Flood", "Lakeshore Flood", "Storm Surge/Tide", "Heavy Rain", "Debris Flow"],
    "Tornadoes": ["Tornado", "Waterspout"],
    "Cold, snow and ice": ["Cold/Wind Chill", "Extreme Cold/Wind Chill", "Frost/Freeze", "Winter Storm", "Winter Weather", "Heavy Snow", "Blizzard", "Ice Storm", "Lake-Effect Snow", "Sleet", "Avalanche"],
    "Rip currents and surf": ["Rip Current", "High Surf", "Sneakerwave", "Astronomical Low Tide"],
    "Storm and other wind": ["Thunderstorm Wind", "High Wind", "Strong Wind", "Marine Strong Wind", "Marine High Wind", "Marine Thunderstorm Wind", "Dust Devil"],
    "Hurricanes": ["Hurricane (Typhoon)", "Hurricane", "Tropical Storm", "Tropical Depression", "Marine Tropical Storm", "Marine Hurricane/Typhoon"],
    "Lightning": ["Lightning", "Marine Lightning"],
    "Wildfires": ["Wildfire"],
}
COST = {"Tropical Cyclone": "Hurricanes and tropical storms", "Severe Storm": "Tornadoes, hail and storm winds", "Drought": "Drought and heat", "Flooding": "Floods", "Wildfire": "Wildfires", "Winter Storm": "Winter storms", "Freeze": "Freezes"}
# Where the victims were. Storm Events has 20 words for it.
PLACE = {"Mobile/Trailer Home": "Mobile homes", "Permanent Home": "Houses", "Vehicle/Towed Trailer": "Vehicles", "In Water": "In the water", "Boating": "In the water", "Boat": "In the water",
         **dict.fromkeys(["Permanent Structure", "Business", "Long Span Roof", "Church", "School"], "Other buildings"),
         **dict.fromkeys(["Outside/Open Areas", "Under Tree", "Camping", "Ball Field", "Golfing", "Heavy Equipment/Construction", "Telephone"], "Outdoors")}
WHERE = {"tornadoes": ["Tornado"], "floods": ["Flash Flood", "Flood", "Heavy Rain", "Coastal Flood", "Lakeshore Flood"], "storm-winds": ["Thunderstorm Wind"],
         "winter-storms": ["Winter Storm", "Winter Weather", "Heavy Snow", "Blizzard", "Ice Storm", "Lake-Effect Snow", "Sleet"]}
HOURS = {"Tornadoes": "Tornado", "Storm winds": "Thunderstorm Wind", "Hail": "Hail", "Flash floods": "Flash Flood", "Lightning": "Lightning"}
MONTH = {m: i for i, m in enumerate("JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split())}


def read(name):
    f = download(URL + name, RAW / "stormevents" / name)
    return pd.read_csv(f, dtype=str, keep_default_na=False)


def storm_events():
    names = set(re.findall(r"StormEvents_\w+-ftp_v1\.0_d\d{4}_c\d{8}\.csv\.gz", requests.get(URL, timeout=60).text))
    late = lambda kind: [n for n in newest(names, kind) if int(re.search(r"_d(\d{4})_", n).group(1)) >= 1996]
    with ThreadPoolExecutor(3) as pool:
        keep = ["EVENT_ID", "EVENT_TYPE", "BEGIN_DATE_TIME", "DEATHS_DIRECT"]
        d = pd.concat(pool.map(lambda n: read(n)[keep], late("details")), ignore_index=True)
        who = pd.concat(pool.map(read, late("fatalities")), ignore_index=True)
    d["EVENT_TYPE"] = d["EVENT_TYPE"].str.strip()
    d["dead"] = pd.to_numeric(d["DEATHS_DIRECT"], errors="coerce").fillna(0).astype(int)
    d["month"], d["hour"] = d["BEGIN_DATE_TIME"].str[3:6].map(MONTH), d["BEGIN_DATE_TIME"].str[10:12].astype(int)
    # 27 tornadoes begin "at midnight" to the minute, 1,000 flash floods: the hour was not known. Hours are counted without them.
    d["sharp"] = d["BEGIN_DATE_TIME"].str[10:15] != "00:00"
    d["at"] = pd.to_datetime(d["BEGIN_DATE_TIME"], format="%d-%b-%y %H:%M:%S")
    return d, who[who["FATALITY_TYPE"] == "D"].merge(d[["EVENT_ID", "EVENT_TYPE"]], on="EVENT_ID")


def record(name):
    """One of the site's own lists: deaths and month of every event, the month -1 where only the year is known."""
    d = json.loads((DATA / f"{name}.json").read_text())
    dead = np.zeros(d["n"])
    if name == "tornadoes":
        dead[d["dead"][0::2]] = d["dead"][1::2]
        t = np.datetime64("1950-01-01", "m") + np.cumsum(d["t"])
    else:
        for i, v in d["dead"]:
            dead[i] = v
        t = np.datetime64("1900-01-01", "m") + np.cumsum(d["t"])
    month = t.astype("datetime64[M]").astype(int) % 12
    for i, how in d.get("loose", []):
        if how == 2:
            month[i] = -1
    return d, dead, month, t


def dark(d, t):
    """True where the sun was down: the same formula as darkness() in assets/js/twisters.js."""
    q, lat, lon = np.pi / 180, np.array(d["a"]) / 1000, np.array(d["o"]) / 1000
    n = (t - np.datetime64("2000-01-01T12:00", "m")).astype(float) / 1440
    g, L = (357.528 + 0.9856003 * n) * q, 280.46 + 0.9856474 * n
    lam, e = (L + 1.915 * np.sin(g) + 0.02 * np.sin(2 * g)) * q, 23.439 * q
    dec, ra = np.arcsin(np.sin(e) * np.sin(lam)), np.arctan2(np.cos(e) * np.sin(lam), np.cos(lam))
    turn = (280.46061837 + 360.98564736629 * n + lon) * q - ra
    return np.sin(lat * q) * np.sin(dec) + np.cos(lat * q) * np.cos(dec) * np.cos(turn) < np.sin(-0.833 * q)


def few(name, one, link):
    """How few events made half of all deaths, and the six worst."""
    d, dead, _, t = record(name)
    order = np.argsort(-dead, kind="stable")
    total = dead.sum()
    half = int(np.searchsorted(np.cumsum(dead[order]), total / 2) + 1)
    title = (lambda i: d["name"].get(str(i), "")) if name == "tornadoes" else (lambda i: d["name"][i])
    return {"n": d["n"], "dead": int(total), "half": half, "none": int((dead == 0).sum()), "at": [int(i) for i in order[:half]] if half < 400 else None,
            "top": [[title(i), str(t[i])[:4], int(dead[i]), f"{link}-{d['id'][i]}"] for i in order[:6]]}


def main():
    d, who = storm_events()
    total, group = int(d["dead"].sum()), {t: k for k, ts in KIND.items() for t in ts}
    kind = d["EVENT_TYPE"].map(group).fillna("Other weather")
    killed = d.groupby(kind)["dead"].sum().sort_values(ascending=False)
    out = {"from": "1996-01", "through": str(d["at"].max())[:7], "total": total, "killed": [[k, int(v)] for k, v in killed.items()]}

    out["where"] = {}
    for name, types in WHERE.items():
        q = who[who["EVENT_TYPE"].isin(types)]["FATALITY_LOCATION"].map(PLACE).fillna("Not recorded").value_counts()
        out["where"][name] = [[k, int(v)] for k, v in q.items()]
    sex = who[who["FATALITY_SEX"].isin(["M", "F"])]
    sex = sex.assign(kind=sex["EVENT_TYPE"].map(group)).groupby("kind")["FATALITY_SEX"].agg(["size", lambda v: int((v == "M").sum())])
    out["men"] = [[k, int(r.iloc[1]), int(r.iloc[0])] for k, r in sex.iterrows()]

    b = pd.read_csv(RAW / "events-US-1980-2024.csv", skiprows=2)
    cost = b.groupby("Disaster")["CPI-Adjusted Cost"].agg(["sum", "size"]).sort_values("sum", ascending=False)
    out["cost"] = [[COST[k], round(float(r["sum"]) / 1000, 1), int(r["size"])] for k, r in cost.iterrows()]

    t, dead, month, at = record("tornadoes")
    r = np.array([-1 if c == "u" else int(c) for c in t["r"]])
    night = dark(t, at)
    out["ratings"] = {"n": [int((r == k).sum()) for k in range(-1, 6)], "dead": [int(dead[r == k].sum()) for k in range(-1, 6)], "night": int(night.sum()), "nightDead": int(dead[night].sum())}

    out["hours"] = {k: d[(d["EVENT_TYPE"] == v) & d["sharp"]].groupby("hour").size().reindex(range(24), fill_value=0).tolist() for k, v in HOURS.items()}
    of = lambda types, col=None: (d[d["EVENT_TYPE"].isin(types)].groupby("month")[col].sum() if col else d[d["EVENT_TYPE"].isin(types)].groupby("month").size()).reindex(range(12), fill_value=0).astype(int).tolist()
    own = lambda name, test=lambda d, m: m >= 0: np.bincount(record(name)[2][test(*[record(name)[k] for k in (0, 2)])], minlength=12).tolist()
    c = json.loads((DATA / "storms.json").read_text())["columns"]
    strong = [int(a[5:7]) - 1 for a, b, w, y in zip(c["start"], c["basin"], c["w"], c["season"]) if b == "NA" and (w or 0) >= 64 and y >= 1950]
    out["months"] = {"Tornadoes": of(["Tornado"]), "Storm winds": of(["Thunderstorm Wind"]), "Flash floods": of(["Flash Flood"]), "Atlantic hurricanes": np.bincount(strong, minlength=12).tolist(), "Large wildfires": own("wildfires"), "Snow and ice storms": own("winter-storms"), "Deaths by heat": of(KIND["Heat"], "dead"), "Deaths by lightning": of(KIND["Lightning"], "dead")}

    w = json.loads((DATA / "wildfires.json").read_text())
    year, acres, cause = (np.datetime64("1900-01-01", "m") + np.cumsum(w["t"])).astype("datetime64[Y]").astype(int) + 1970, np.array(w["v"], float), np.array(list(w["cause"]))
    known = year >= 2014
    out["fires"] = {"from": 2014, "through": int(year.max()), **{n: [int((known & (cause == c)).sum()), round(float(np.nansum(acres[known & (cause == c)])))] for n, c in (("people", "h"), ("nature", "n"), ("unknown", "-"))}}

    out["few"] = {n: few(n, *q) for n, q in {"earthquakes": ("earthquake", "quake"), "tsunamis": ("tsunami", "tsunami"), "eruptions": ("eruption", "eruption"), "world-floods": ("flood", "world-flood"), "tornadoes": ("tornado", "tornado")}.items()}
    write_json(DATA / "pictures.json", out)
    print(json.dumps(out, ensure_ascii=False)[:6000])


if __name__ == "__main__":
    main()
