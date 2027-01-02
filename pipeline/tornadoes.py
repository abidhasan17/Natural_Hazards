"""
Every tornado on record in the United States, 1950 to now.

    python pipeline/tornado_events.py     # first: NOAA Storm Events, the county rows
    python pipeline/tornadoes.py          # then: this, about two minutes

Writes data/tornadoes.json (one line of numbers per tornado, for charts and maps) and
data/tornado/<year>.json (tracks, county pieces and survey text, for single pages).

Backbone: the Storm Prediction Center list. Text, damage by county, end times and victims
come from Storm Events. The two are joined in tornado_link.py.
"""
import csv
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path

import numpy as np
import pandas as pd

from common import CURATED, DATA, RAW, ROOT, download, write_json
from geography import atlas, polygons
from tornado_link import KM, chain, doubles, km, link, tidy_rows, utc_offset
from tornado_survey import surveyed

SPC = "https://www.spc.noaa.gov/wcm/data/1950-2025_actual_tornadoes.csv"
EPOCH = pd.Timestamp("1950-01-01")
EF_FROM = pd.Timestamp("2007-02-01 06:00")                    # the Enhanced Fujita scale took over that day
# Lowest wind of each class in mph, Fujita and Enhanced Fujita (3-second gust).
EF = [65, 86, 111, 136, 166, 201, 400]
UNIT = {"": 1, "K": 1e3, "M": 1e6, "B": 1e9}


# Before 1996 damage is a class. Storm Events writes each class as one amount near its middle; so does this.
LOSS_CLASS = {1: 30, 2: 250, 3: 2500, 4: 25e3, 5: 250e3, 6: 2.5e6, 7: 25e6, 8: 250e6, 9: 2.5e9}


def spc_list():
    s = pd.read_csv(download(SPC, RAW / "spc_tornadoes.csv"), low_memory=False, dtype={"om": str})
    s["line"] = np.arange(len(s)) + 2                             # its line in the file, where the heading is line 1
    twice = s.duplicated(["yr", "om"], keep=False)                # three numbers were given out twice: the time tells them apart
    s["key"] = s["yr"].astype(str) + ":" + s["om"] + np.where(twice, ":" + s["time"].str.replace(":", ""), "")
    # Times are CST. Code 9 is GMT. Code 6 is not explained; Storm Events has MDT for all of these, which is as far from UTC as CST.
    # Code 0 means unknown; CST is assumed.
    shift = pd.to_timedelta(s["tz"].map({9: 0}).fillna(6), unit="h")
    s["b"] = pd.to_datetime(s["date"] + " " + s["time"]) + shift
    s["e"] = pd.to_datetime(s["edat"] + " " + s["etime"], errors="coerce") + shift
    s["mag"] = pd.to_numeric(s["mag"], errors="coerce").fillna(-9).astype(int)
    none = s["elat"] == 0
    s.loc[none, "elat"], s.loc[none, "elon"] = s["slat"], s["slon"]
    s["fc"] = s["fc"].astype(str).str.upper().isin(["1", "TRUE"])
    s["usd"] = np.where(s["yr"] < 1996, s["loss"].map(LOSS_CLASS), s["loss"] * np.where(s["yr"] < 2007, 1e6, 1))      # millions until 2006, then dollars
    s["usd"] = s["usd"].fillna(0)
    s = rejoin(s)
    # A number for every tornado of a year. Until 2006 the official one, since then its place in the year,
    # because the official one became a date. Three old numbers were given out twice.
    old = s["yr"] < 2007
    s.loc[old, "no"] = pd.to_numeric(s.loc[old, "om"]) + 500_000 * s[old].duplicated(["yr", "om"])
    s.loc[~old, "no"] = s[~old].sort_values("om").groupby("yr").cumcount() + 1
    s["om"] = s["no"].astype(int)
    return s


def rejoin(s):
    """
    Since 2007 the list has some tornadoes in two lines, cut at a county line. Lines are put back together
    where one begins within 300 m and a minute of the end of another in the next county. In 9 of 10 of
    these the survey text says that the tornado crossed; in the other close pairs it mostly does not.
    """
    n = s.assign(i=s.index)[s["yr"] >= 2007][["i", "date", "stf", "f1", "slat", "slon", "elat", "elon", "b", "e"]]
    p = n.merge(n, on="date", suffixes=("", "2"))
    km = np.hypot((p["slat2"] - p["elat"]) * 111.2, (p["slon2"] - p["elon"]) * 111.2 * np.cos(np.radians(p["elat"])))
    p = p[(p["i"] != p["i2"]) & (km < 0.3) & ((p["b2"] - p["e"]).abs() <= pd.Timedelta(minutes=1)) & ((p["stf"] != p["stf2"]) | (p["f1"] != p["f12"]))]
    head = {}
    s["more_lines"] = ""
    for q in p.sort_values("b").itertuples():
        a, b = head.get(q.i, q.i), q.i2
        if a == b or b in head:
            continue
        for k in ("len", "inj", "fat", "usd"):
            s.loc[a, k] += s.loc[b, k]
        for k in ("wid", "mag"):
            s.loc[a, k] = max(s.loc[a, k], s.loc[b, k])
        for k in ("elat", "elon", "e"):
            s.loc[a, k] = s.loc[b, k]
        s.loc[a, "more_lines"] = f"{s.loc[a, 'more_lines']} {s.loc[b, 'line']}".strip()
        s.loc[a, "ns"] = s.loc[a, "ns"] + (s.loc[a, "stf"] != s.loc[b, "stf"])
        spare = [k for k in ("f2", "f3", "f4") if not s.loc[a, k]]
        if spare and s.loc[a, "stf"] == s.loc[b, "stf"]:
            s.loc[a, spare[0]] = s.loc[b, "f1"]
        head[b] = a
    print(len(s), "lines in the SPC list,", len(head), "rejoined at a county line")
    return s.drop(index=list(head)).reset_index(drop=True)


# ---- names ----------------------------------------------------------------------------------

class Counties:
    """County names by FIPS code, with the word each state uses."""

    def __init__(self):
        self.name = {int(g["id"]): g["properties"]["name"] for g in atlas("us-atlas", "counties-10m")["objects"]["counties"]["geometries"]}
        topo = atlas("us-atlas", "states-10m")
        shapes = topo["objects"]["states"]["geometries"]
        self.state = {int(g["id"]): g["properties"]["name"] for g in shapes}
        # Land area in km2, from the outlines on a sphere.
        code, self.area = {g["properties"]["name"]: int(g["id"]) for g in shapes}, {}
        for name, rings in polygons(topo, "states"):
            self.area[code[name]] = self.area.get(code[name], 0) + sum(sphere_area(r) * (1 if k == 0 else -1) for k, r in enumerate(rings))

    def __call__(self, sf, cf, fallback=""):
        code = int(sf) * 1000 + int(cf) if cf == cf else 0
        n = self.name.get(code) or proper(re.sub(r"\s*\((C|P)\)$", "", fallback))
        if not n:
            return ""
        if sf == 22:
            return n + " Parish"
        if sf in (2, 11, 60, 66, 72, 78) or (sf == 51 and cf >= 500) or n.endswith("City"):      # Alaska, Washington, the territories, free cities
            return n
        return n + " County"


def sphere_area(ring):
    """km2 inside a ring of longitudes and latitudes."""
    lon, sin = np.radians(ring[:, 0]), np.sin(np.radians(ring[:, 1]))
    return abs(float(np.sum((lon[1:] - lon[:-1]) * (sin[1:] + sin[:-1])) / 2)) * 6371.0 ** 2


SMALL = {"Of", "The", "And", "In", "At", "On", "La", "De", "Du"}
SPELLED = {"Spgs": "Springs", "Hgts": "Heights", "Jct": "Junction", "Arpt": "Airport", "Muni": "Municipal", "Ft": "Fort", "Mt": "Mount",
           "Vlg": "Village", "Lk": "Lake", "Bch": "Beach", "Is": "Island", "Pk": "Park", "Cty": "City", "Intl": "International", "Regl": "Regional",
           "Ctr": "Center", "Crk": "Creek", "Vly": "Valley", "Riv": "River", "Afb": "Air Force Base", "Rgnl": "Regional", "Hts": "Heights", "Spg": "Spring"}


def proper(name):
    """'SULPHUR SPGS' -> 'Sulphur Springs', 'MCCOOK' -> 'McCook'."""
    out = []
    for i, w in enumerate(re.sub(r"\s+", " ", name.strip()).split(" ")):
        w = "-".join(p[:1].upper() + p[1:].lower() for p in w.split("-"))
        w = re.sub(r"^(Mc|O')([a-z])", lambda m: m.group(1) + m.group(2).upper(), w)
        w = re.sub(r"^\((\w)", lambda m: "(" + m.group(1).upper(), w)
        w = SPELLED.get(w.rstrip("."), w)
        out.append(w.lower() if i and w in SMALL and w not in ("La", "De", "Du") else w)
    return " ".join(out)


# ---- numbers out of text ----------------------------------------------------------------------

def dollars(text):
    m = re.fullmatch(r"\s*(\d*\.?\d+)\s*([KMB]?)\s*", str(text).upper())
    return float(m.group(1)) * UNIT[m.group(2)] if m else 0.0


SPEED = re.compile(r"(\d{2,3})(?:\s*(?:-|–|to|and)\s*(\d{2,3}))?\s*-?\s*(?:mph|m\.p\.h|miles per hour|miles an hour)", re.I)
NOT_IT = re.compile(r"(straight|downburst|microburst|thunderstorm wind|mov(?:ed|ing|ement)|travel|forward|translat|radar|doppler|hail|rear flank|inflow|gust(?:s)? front|measured)[^.]{0,45}$", re.I)


STATED = re.compile(r"(?:max(?:imum)?|peak)[^.]{0,30}?wind[^.]{0,60}?" + SPEED.pattern, re.I)


def wind_in_text(text, r):
    """
    Peak wind the survey text gives, mph; 0 when none. Only speeds inside the range of the rating count.
    "Maximum winds of ..." wins over any other speed in the text.
    """
    if r != r or r < 0 or not text:
        return 0
    lo, hi = EF[int(r)], EF[int(r) + 1] - 1
    whole = lambda m: m.group(2) and abs(int(m.group(1)) - lo) <= 1 and abs(int(m.group(2)) - hi) <= 1      # "166 to 200 mph" only repeats the class
    stated = [int(m.group(2) or m.group(1)) for m in STATED.finditer(text) if not whole(m) and not NOT_IT.search(m.group(0)[:-4])]
    stated = [v for v in stated if lo <= v <= hi]
    if stated:
        return max(stated)
    best = 0
    for m in SPEED.finditer(text):
        near = text[max(0, m.start() - 110):m.end() + 50]
        v = int(m.group(2) or m.group(1))
        if lo <= v <= hi and not whole(m) and re.search(r"wind|gust|ef.?\d|peak|maximum|estimat", near, re.I) and not NOT_IT.search(text[max(0, m.start() - 70):m.start()]):
            best = max(best, v)
    return best


LOST = "\ufffd"


def mend(text):
    """Characters outside ASCII were lost before the files were published. Put back the ones that can be told."""
    if LOST not in text:
        return text
    three, two = f"(?<!{LOST}){LOST}{{3}}(?!{LOST})", f"(?<!{LOST}){LOST}{{2}}(?!{LOST})"
    for find, put in ((rf"(?<=[A-Za-z]){three}(?=(s|t|re|ve|ll|d)\b)", "'"), (rf"(?<=\d){three}", "'"), (rf"(?<=[A-Za-z]){three}(?=[A-Za-z])", " - "),
                      (rf"(^|(?<=[\s(])){three}(?=\S)", '"'), (three, '"'), (rf"(?<=\d){two}(?= ?(angle|F\b))", "°"), (rf"(?<=\d){two}", "x"),
                      (rf"fa{two}ade", "façade"), (rf"A{two}asco", "Añasco"), (rf"{two}(?= (mile|of a mile))", "(fraction lost)"), (f"{LOST}+", " ")):
        text = re.sub(find, put, text)
    return text


def clean(text):
    """Old files break lines with | and leave double blanks. Keep paragraphs, drop the rest."""
    t = mend(text).replace("||", "\n").replace("|", " ").replace("\r", "")
    return re.sub(r"[ \t]+", " ", re.sub(r"\s*\n\s*", "\n", t)).strip()


# ---- one tornado ----------------------------------------------------------------------------------

def ints(v):
    return int(v) if v == v else 0


def track(rows, start, end, length):
    """
    Points the tornado passed: start, the county lines it crossed, end. rows are in time order.
    County points are used only where they fit the start and end given.
    """
    pts = [start]
    line = km(*start, *end)
    if rows:
        own = [(rows[0]["la"], rows[0]["lo"])] + [(q["lb"], q["lp"]) for q in rows]
        own = [p for p in own if p[0] == p[0]]
        reach = sum(km(*a, *b) for a, b in zip(own, own[1:]))
        want = max(length * 1.609, 0.1)
        # The SPC list keeps only one state's part of a few old tornadoes. Take the longer chain when it fits the length.
        if len(own) > 1 and abs(reach - want) + 3 < abs(line - want) and min(km(*start, *p) for p in own) < 6:
            return own
        for p in own[1:-1]:
            detour = km(*pts[-1], *p) + km(*p, *end) - km(*pts[-1], *end)
            if detour < 1.5 + 0.06 * line and km(*pts[-1], *p) > 0.2 and km(*p, *end) > 0.2:
                pts.append(p)
    return pts + [end]


REGISTRY = ROOT / "datasets" / "registry" / "us-tornado.csv"


def published():
    """{number in a source: id on the website} of every tornado that has had a page. Its address must not change when the sources do."""
    if not REGISTRY.exists():
        return {}
    return {k: int(r["website"]) for r in csv.DictReader(open(REGISTRY, encoding="utf-8")) if r["website"] for k in r["keys"].split()}


def addresses(made, kept):
    """
    Gives every tornado the address it had before: first after its line in the SPC list, which is the whole tornado, then after
    its pieces, which can move from one tornado to another. What is left gets the number of its first piece that is free.
    """
    done, used = set(), set()
    for keys in (lambda m: [f"spc:{m['key']}"], lambda m: [f"se:{e}" for e in m["rows"]]):
        for k, m in enumerate(made):
            old = [] if k in done else [i for i in map(kept.get, keys(m)) if i is not None and i not in used]
            if old:
                m["id"] = old[0]
                done.add(k)
                used.add(old[0])
    taken = used | set(kept.values())
    for k, m in enumerate(made):
        if k not in done:
            # All its pieces can be addresses of others. Then it gets one of the kind 2014n603934, year and end of the event number.
            spare = [-(m["b"].year * 10 ** 6 + int(e) % 10 ** 6) for e in m["rows"]]
            m["id"] = next(i for i in [int(e) for e in m["rows"]] + [m["id"]] + spare if i not in taken)
            taken.add(m["id"])
    assert len({m["id"] for m in made}) == len(made), "two tornadoes with one address"


def in_order(g, t):
    """County rows in the order of the path. Before 1996 all rows of a tornado have the same time: then the one nearest to the touchdown comes first."""
    far = lambda q: km(q["la"], q["lo"], t.slat, t.slon) if t is not None and q["la"] == q["la"] else 1e9
    return sorted(g, key=lambda q: (q["b"], far(q), int(q["EVENT_ID"])))


def build(rows, spc, county):
    last, made, mine, loose, kept = int(spc["yr"].max()), [], {}, {}, published()
    for q in rows.sort_values(["b", "EVENT_ID"]).to_dict("records"):
        if q["om"] >= 0:
            mine.setdefault((q["year"], q["om"]), []).append(q)
        elif q["year"] >= 2007 and q["la"] == q["la"] and not q["double_of"]:
            loose.setdefault(q["chain"], []).append(q)
    for t in spc.itertuples():
        made.append(one(in_order(mine.get((t.yr, t.om), []), t), t, county))
    # Tornadoes only Storm Events has: all of them after the SPC list ends, and late additions before.
    for g in loose.values():
        made.append(one(g, None, county))
    addresses(made, kept)
    made.sort(key=lambda m: (m["b"], m["id"]))
    print(len(made), "tornadoes,", sum(m["id"] < 0 for m in made), "only in the SPC list,", sum(m["om"] is None and m["b"].year <= last for m in made), "up to", last, "only in Storm Events")
    return made


def together(key, pieces, year):
    """Damage of all counties. Until 1995 the figure is a class ("$50 to 500 million"), so the largest stands for the whole."""
    v = [p[key] for p in pieces] or [0]
    return max(v) if year < 1996 else sum(v)


def hour_off(t, b):
    """
    In 1993 to 1995 the SPC list is exactly an hour off for more than half of the tornadoes outside Central time, as if the
    zone had been converted twice. Where a text in Storm Events names the clock time, it agrees with Storm Events.
    """
    return 1993 <= t.yr <= 1995 and abs(abs((b - t.b).total_seconds()) - 3600) <= 120


def one(g, t, county):
    """One tornado from its county rows (dicts, in time order; may be empty) and its SPC line (may be None)."""
    b = t.b if t is not None else g[0]["b"]
    if g and t is not None and (abs((g[0]["b"] - t.b).total_seconds()) < 900 or hour_off(t, g[0]["b"])):
        b = g[0]["b"]
    if g and b.year >= 1996:
        dur = max(0, round((max(q["e"] for q in g) - g[0]["b"]).total_seconds() / 60))
    else:
        dur = max(0, round((t.e - t.b).total_seconds() / 60)) if not g and t.e == t.e and t.e - t.b < pd.Timedelta(hours=6) else 0
    length = float(t.len) if t is not None else sum(q["len"] for q in g if q["len"] == q["len"])
    if t is not None:
        start, end = (float(t.slat), float(t.slon)), (float(t.elat), float(t.elon))
    else:
        start, end = (g[0]["la"], g[0]["lo"]), (g[-1]["lb"], g[-1]["lp"])
        end = end if end[0] == end[0] else start
    since = lambda v: int((v - EPOCH).total_seconds() // 60)
    pieces = []
    for q in g:
        pieces.append({"sf": int(q["sf"]), "cf": ints(q["cf"]), "name": county(q["sf"], q["cf"], q["CZ_NAME"]), "b": since(q["b"]), "e": since(q["e"]),
                       "r": int(q["r"]) if q["r"] == q["r"] else -1, "len": round(q["len"], 2) if q["len"] == q["len"] else 0, "wid": ints(q["wid"]), "dead": ints(q["dead"]), "hurt": ints(q["hurt"]),
                       "usd": round(dollars(q["DAMAGE_PROPERTY"])), "crop": round(dollars(q["DAMAGE_CROPS"])), "mph": wind_in_text(q["EVENT_NARRATIVE"], q["r"]) if b >= EF_FROM else 0,
                       "from": proper(q["BEGIN_LOCATION"]), "to": proper(q["END_LOCATION"]), "text": clean(q["EVENT_NARRATIVE"]), "ev": int(q["EVENT_ID"]), "src": q["SOURCE"].strip()})
    states = list(dict.fromkeys(p["sf"] for p in pieces)) or [int(t.stf)]
    if pieces and pieces[0]["cf"]:
        fips = pieces[0]["sf"] * 1000 + pieces[0]["cf"]
    else:
        fips = int(t.stf) * 1000 + int(t.f1) if t is not None and t.f1 > 0 else states[0] * 1000
    best = max((p["r"] for p in pieces), default=-1)
    top = max(int(t.mag), -1) if t is not None else best
    # The list gives a few tornadoes the rating of their first county (St. Louis 2025). A tornado has the highest
    # rating along its path, so take that where the counties add up to the length in the list.
    if t is not None and g and b >= EF_FROM and abs(sum(p["len"] for p in pieces) - length) <= 0.1 * length + 0.2:
        top = max(top, best)
    return {"id": int(g[0]["EVENT_ID"]) if g else -(int(t.yr) * 10 ** 6 + int(t.om)), "om": int(t.om) if t is not None else None, "b": b, "dur": dur, "r": top, "ef": b >= EF_FROM,
            "guess": bool(t is not None and t.fc), "len": length, "wid": int(t.wid) if t is not None else max(p["wid"] for p in pieces),
            "dead": int(t.fat) if t is not None else sum(p["dead"] for p in pieces), "hurt": int(t.inj) if t is not None else sum(p["hurt"] for p in pieces),
            "usd": round(t.usd) if t is not None and (not g or (b.year >= 1996 and not any(q["DAMAGE_PROPERTY"].strip() for q in g))) else together("usd", pieces, b.year), "crop": together("crop", pieces, b.year), "mph": max([p["mph"] for p in pieces if p["r"] == top], default=0),
            "zone": utc_offset(g[0]["CZ_TIMEZONE"].strip()) if g and b.year >= 1996 else -6, "path": track(g, start, end, length), "states": states, "fips": fips, "pieces": pieces,
            "ends": [((q["la"], q["lo"]), (q["lb"], q["lp"]), q["b"], int(q["r"]) if q["r"] == q["r"] else -1, float(q["len"])) for q in g if q["la"] == q["la"] and q["lb"] == q["lb"]],
            "key": t.key if t is not None else "", "ep": g[0]["EPISODE_ID"] if g else "", "wfo": g[0]["WFO"].strip() if g else "", "rows": [q["EVENT_ID"] for q in g]}


# ---- output --------------------------------------------------------------------------------------------

def victims():
    """{EVENT_ID: Counter of places where people died}, direct deaths only."""
    d = pd.read_parquet(RAW / "tornado_fatalities.parquet")
    d = d[d["FATALITY_TYPE"] == "D"]
    return {k: Counter(v) for k, v in d.groupby("EVENT_ID")["FATALITY_LOCATION"].apply(list).items()}


def names(made):
    """
    {tornado id: common name}, from curated/tornado_names.csv. A row gives the local date, a town on the
    track and the rating; the tornado that passed closest to the town that day must have that rating.
    """
    called = {}
    for row in csv.DictReader(open(CURATED / "tornado_names.csv", encoding="utf-8")):
        lat, lon, day = float(row["lat"]), float(row["lon"]), pd.Timestamp(row["date"]) + pd.Timedelta(hours=6)
        near = []
        for m in made:
            if day <= m["b"] <= day + pd.Timedelta(hours=26) and m["r"] == int(row["rating"]):
                p = m["path"]
                near.append((min(to_segment(lat, lon, a, z) for a, z in zip(p, p[1:] or p)), -m["len"], m["id"]))
        gap, _, best = min(near, default=(999, 0, 0))
        if gap > 12:
            sys.exit(f"curated/tornado_names.csv: nothing rated {row['rating']} within 12 km of {row['name']} on {row['date']} (closest {gap:.0f} km)")
        if best in called:
            sys.exit(f"curated/tornado_names.csv: {row['name']} and {called[best]} are the same tornado, {best}")
        called[best] = row["name"]
    return called


def to_segment(lat, lon, a, z):
    """km from a point to the line from a to z."""
    c = np.cos(np.radians(lat))
    x, y, dx, dy = (lon - a[1]) * c, lat - a[0], (z[1] - a[1]) * c, z[0] - a[0]
    n = dx * dx + dy * dy
    f = min(1, max(0, (x * dx + y * dy) / n)) if n else 0
    return KM * float(np.hypot(x - f * dx, y - f * dy))


def write(made, episodes, county):
    called, where = names(made), victims()
    states = sorted({s for m in made for s in m["states"]})
    # Where people died, all tornadoes since 1996 together; earlier files seldom say.
    places = sum((where.get(e, Counter()) for m in made if m["b"].year >= 1996 for e in m["rows"]), Counter())
    places = {(k or "Not recorded"): v for k, v in places.most_common()}
    place = {s: i for i, s in enumerate(states)}
    minute = [int((m["b"] - EPOCH).total_seconds() // 60) for m in made]
    q = lambda v: int(round(v * 1000))
    ends = [(q(m["path"][0][0]), q(m["path"][0][1]), q(m["path"][-1][0]), q(m["path"][-1][1])) for m in made]
    few = lambda key, k=1: [v for i, m in enumerate(made) if m[key] for v in (i, round(m[key] / k))]
    write_json(DATA / "tornadoes.json", {
        "source": "Storm Prediction Center tornado list and NOAA Storm Events", "through": str(max(m["b"] for m in made).date()), "n": len(made),
        "states": [county.state[s] for s in states], "fips": states, "area": [round(county.area[s]) for s in states], "died": places, "id": [m["id"] for m in made], "t": [minute[0]] + np.diff(minute).tolist(), "dur": few("dur"),
        "a": [e[0] for e in ends], "o": [e[1] for e in ends], "da": [e[2] - e[0] for e in ends], "do": [e[3] - e[1] for e in ends],
        "r": "".join("u" if m["r"] < 0 else str(m["r"]) for m in made), "s": [place[m["states"][0]] for m in made],
        "also": [[i] + [place[s] for s in m["states"][1:]] for i, m in enumerate(made) if len(m["states"]) > 1],
        "c": [m["fips"] % 1000 for m in made], "w": [m["wid"] for m in made], "l": [round(m["len"] * 10) for m in made],
        "dead": few("dead"), "hurt": few("hurt"), "usd": few("usd", 1000), "mph": few("mph"), "guess": [i for i, m in enumerate(made) if m["guess"]],
        "name": {str(i): called[m["id"]] for i, m in enumerate(made) if m["id"] in called}})
    write_json(DATA / "tornado-days.json", {r["date"].replace("-", ""): r["name"] for r in csv.DictReader(open(CURATED / "outbreaks.csv", encoding="utf-8"))})
    folder = DATA / "tornado"
    folder.mkdir(exist_ok=True)
    for old in folder.glob("[12]*.json"):
        old.unlink()
    for year in sorted({m["b"].year for m in made}):
        some, used = [], {}
        for i, m in enumerate(made):
            if m["b"].year != year:
                continue
            died = sum((where.get(e, Counter()) for e in m["rows"]), Counter())
            e = {"id": m["id"], "path": [[round(a, 5 if "survey" in m else 4), round(o, 5 if "survey" in m else 4)] for a, o in m["path"]], "z": m["zone"]}
            if "survey" in m:
                e["line"] = m["survey"]
            if m["pieces"]:
                e["in"] = [{k: v for k, v in p.items() if v or k in ("r", "b", "e")} for p in m["pieces"]]
            if m["ep"]:
                e["ep"] = int(m["ep"])
                used[m["ep"]] = clean(episodes.get(m["ep"], ""))
            if m["wfo"]:
                e["wfo"] = m["wfo"]
            if m["crop"]:
                e["crop"] = m["crop"]
            if died:
                e["died"] = dict(died.most_common())
            some.append(e)
        write_json(folder / f"{year}.json", {"year": year, "episodes": {k: v for k, v in used.items() if v}, "tornadoes": some})
    print("tornadoes.json", round((DATA / "tornadoes.json").stat().st_size / 1e6, 2), "MB, year files", round(sum(f.stat().st_size for f in folder.glob("*.json")) / 1e6, 1), "MB")


def linked(spc):
    """Storm Events rows with the tornado each belongs to. Kept in raw/ under a name made from everything that goes in."""
    source, code = RAW / "tornado_rows.parquet", Path(__file__).with_name("tornado_link.py")
    inputs = pd.util.hash_pandas_object(spc[["yr", "om", "b", "mag", "inj", "fat", "slat", "slon", "elat", "elon", "len", "wid", "stf", "ns", "f1", "f2", "f3", "f4"]]).to_numpy().tobytes()
    key = hashlib.sha1(inputs + code.read_bytes() + str(source.stat().st_mtime_ns).encode()).hexdigest()[:12]
    kept = RAW / f"tornado_linked-{key}.parquet"
    if kept.exists():
        return pd.read_parquet(kept)
    rows = settle(link(tidy_rows(source), spc))
    rows.to_parquet(kept)
    return rows


def settle(rows):
    """Leftover rows before the SPC list ends still need chains of their own, unless they only repeat another entry."""
    rows = rows.assign(double_of=0)
    for i, n in doubles(rows).items():
        rows.loc[i, "double_of"] = n
    for _, g in rows[(rows["om"] < 0) & (rows["chain"] < 0)].groupby("year"):
        rows.loc[g.index, "chain"] = g.index.to_numpy()[chain(g.reset_index(drop=True))]
    return rows


def fill_winds(made):
    """The survey text states the wind of about half the tornadoes. Where it does not, the survey line may."""
    n = 0
    for m in made:
        v, r = m.get("said", 0), m["r"]
        if not v or r < 0 or not EF[r] <= v < EF[r + 1] or m["mph"]:
            continue
        m["mph"], n = v, n + 1
        best = [p for p in m["pieces"] if p["r"] == r]
        if best:
            max(best, key=lambda p: p["len"])["mph"] = v
    print(n, "winds from survey lines")


def alias(rows, made):
    """{event: tornado} for every event of Storm Events that is not itself the address of a page: a later piece of a tornado, or a repeated entry."""
    home = {int(e): m["id"] for m in made for e in m["rows"]}
    home.update({int(e): home[int(n)] for e, n in zip(rows["EVENT_ID"], rows["double_of"]) if n and int(n) in home})
    pages = {m["id"] for m in made}
    return {str(e): i for e, i in sorted(home.items()) if e not in pages and e != i}


def main():
    spc = spc_list()
    rows, county = linked(spc), Counties()
    episodes = rows[rows["EPISODE_NARRATIVE"] != ""].drop_duplicates("EPISODE_ID").set_index("EPISODE_ID")["EPISODE_NARRATIVE"].to_dict()
    made = build(rows, spc, county)
    surveyed(made)
    fill_winds(made)
    write(made, episodes, county)
    write_json(DATA / "tornado-alias.json", alias(rows, made))


if __name__ == "__main__":
    main()
