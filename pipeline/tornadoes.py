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
import json
import re
import sys
from collections import Counter

import numpy as np
import pandas as pd

from common import CURATED, DATA, RAW, download, write_json
from geography import atlas, polygons
from tornado_link import KM, chain, km, link, tidy_rows, utc_offset

SPC = "https://www.spc.noaa.gov/wcm/data/1950-2024_actual_tornadoes.csv"
EPOCH = pd.Timestamp("1950-01-01")
EF_FROM = pd.Timestamp("2007-02-01 06:00")                    # the Enhanced Fujita scale took over that day
# Lowest wind of each class in mph, Fujita and Enhanced Fujita (3-second gust).
EF = [65, 86, 111, 136, 166, 201, 400]
UNIT = {"": 1, "K": 1e3, "M": 1e6, "B": 1e9}


def spc_list():
    s = pd.read_csv(download(SPC, RAW / "spc_tornadoes.csv"), low_memory=False)
    s["b"] = pd.to_datetime(s["date"] + " " + s["time"]) + pd.Timedelta(hours=6)      # all times are CST
    s["mag"] = pd.to_numeric(s["mag"], errors="coerce").fillna(-9).astype(int)
    none = s["elat"] == 0
    s.loc[none, "elat"], s.loc[none, "elon"] = s["slat"], s["slon"]
    s["fc"] = s["fc"].astype(str).str.upper().isin(["1", "TRUE"])
    return s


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
        if sf in (2, 11) or (sf == 51 and cf >= 500) or n.endswith("City"):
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


def build(rows, spc, county):
    last, made, mine, loose = int(spc["yr"].max()), [], {}, {}
    for q in rows.sort_values("b").to_dict("records"):
        if q["om"] >= 0:
            mine.setdefault((q["year"], q["om"]), []).append(q)
        elif q["year"] >= 2007 and q["la"] == q["la"]:
            loose.setdefault(q["chain"], []).append(q)
    for t in spc.itertuples():
        made.append(one(mine.get((t.yr, t.om), []), t, county))
    # Tornadoes only Storm Events has: all of them after the SPC list ends, and late additions before.
    for g in loose.values():
        made.append(one(g, None, county))
    made.sort(key=lambda m: (m["b"], m["id"]))
    print(len(made), "tornadoes,", sum(m["id"] < 0 for m in made), "only in the SPC list,", sum(m["om"] is None and m["b"].year <= last for m in made), "up to", last, "only in Storm Events")
    return made


def together(key, pieces, year):
    """Damage of all counties. Until 1995 the figure is a class ("$50 to 500 million"), so the largest stands for the whole."""
    v = [p[key] for p in pieces] or [0]
    return max(v) if year < 1996 else sum(v)


def one(g, t, county):
    """One tornado from its county rows (dicts, in time order; may be empty) and its SPC line (may be None)."""
    b = t.b if t is not None else g[0]["b"]
    if g and t is not None and abs((g[0]["b"] - t.b).total_seconds()) < 900:
        b = g[0]["b"]
    dur = max(0, round((max(q["e"] for q in g) - g[0]["b"]).total_seconds() / 60)) if g and b.year >= 1996 else 0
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
    top = max(int(t.mag) if t is not None else max(p["r"] for p in pieces), -1)
    return {"id": int(g[0]["EVENT_ID"]) if g else -(int(t.yr) * 10 ** 6 + int(t.om)), "om": int(t.om) if t is not None else None, "b": b, "dur": dur, "r": top, "ef": b >= EF_FROM,
            "guess": bool(t is not None and t.fc), "len": length, "wid": int(t.wid) if t is not None else max(p["wid"] for p in pieces),
            "dead": int(t.fat) if t is not None else sum(p["dead"] for p in pieces), "hurt": int(t.inj) if t is not None else sum(p["hurt"] for p in pieces),
            "usd": together("usd", pieces, b.year), "crop": together("crop", pieces, b.year), "mph": max([p["mph"] for p in pieces if p["r"] == top], default=0),
            "zone": utc_offset(g[0]["CZ_TIMEZONE"].strip()) if g and b.year >= 1996 else -6, "path": track(g, start, end, length), "states": states, "fips": fips, "pieces": pieces,
            "ep": g[0]["EPISODE_ID"] if g else "", "wfo": g[0]["WFO"].strip() if g else "", "rows": [q["EVENT_ID"] for q in g]}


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
            e = {"id": m["id"], "path": [[round(a, 4), round(o, 4)] for a, o in m["path"]], "z": m["zone"]}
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
    """Storm Events rows with the tornado each belongs to. Kept in raw/ until an input changes."""
    source, kept = RAW / "tornado_rows.parquet", RAW / "tornado_linked.parquet"
    inputs = [source, RAW / "spc_tornadoes.csv"]
    if kept.exists() and kept.stat().st_mtime > max(p.stat().st_mtime for p in inputs):
        return pd.read_parquet(kept)
    rows = link(tidy_rows(source), spc)
    # Leftover rows before the SPC list ends still need chains of their own.
    for _, g in rows[(rows["om"] < 0) & (rows["chain"] < 0)].groupby("year"):
        rows.loc[g.index, "chain"] = g.index.to_numpy()[chain(g.reset_index(drop=True))]
    rows.to_parquet(kept)
    return rows


def main():
    spc = spc_list()
    rows, county = linked(spc), Counties()
    episodes = rows[rows["EPISODE_NARRATIVE"] != ""].drop_duplicates("EPISODE_ID").set_index("EPISODE_ID")["EPISODE_NARRATIVE"].to_dict()
    write(build(rows, spc, county), episodes, county)


if __name__ == "__main__":
    main()
