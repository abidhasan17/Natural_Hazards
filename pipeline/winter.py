"""
Snowstorms since 1900 by the Regional Snowfall Index of NOAA NCEI, and ice storms since 1996.

    python pipeline/storm_events.py    # first
    python pipeline/winter.py

The index (1 to 5) weighs how much snow fell on how many people in one of six regions of the eastern two
thirds of the United States. Ice storms are not in it; those come from NOAA Storm Events, as do deaths and damage.
"""
import json
import re

import numpy as np
import pandas as pd

from common import RAW, download
from floods import place, rows
from geography import atlas
from record import cut, save
from tornadoes import clean

PAGE = "https://www.ncei.noaa.gov/access/monitoring/rsi/section/societal-impacts"
HISTORIC = "https://www.ncei.noaa.gov/access/monitoring/rsi/historic-storms/data.json"
REGIONS = {"northeast": ("Northeast", "CT DE ME MD MA NH NJ NY PA RI VT"), "ohio-valley": ("Ohio Valley", "IL IN KY MO OH TN WV"), "upper-midwest": ("Upper Midwest", "IA MI MN WI"),
           "southeast": ("Southeast", "AL FL GA NC SC VA"), "south": ("South", "AR KS LA MS OK TX"), "northern-rockies-and-plains": ("Northern Rockies and Plains", "MT NE ND SD WY")}
NAMES = pd.read_csv(__file__.replace("winter.py", "curated/states.csv")).set_index("st")["name"].to_dict()
KINDS = {"Winter Storm": "Winter storm", "Blizzard": "Blizzard", "Ice Storm": "Ice storm", "Heavy Snow": "Heavy snow", "Lake-Effect Snow": "Lake-effect snow", "Winter Weather": "Winter weather", "Sleet": "Sleet"}
WORDS = re.compile(r"\b(NORTH|SOUTH|EAST|WEST|NORTHERN|SOUTHERN|EASTERN|WESTERN|CENTRAL|NORTHWEST|NORTHEAST|SOUTHWEST|SOUTHEAST|NORTHWESTERN|NORTHEASTERN|SOUTHWESTERN|SOUTHEASTERN|COASTAL|INLAND|INTERIOR|UPPER|LOWER|FAR|EXTREME|COUNTY|VALLEYS?|MOUNTAINS?|HIGHER ELEVATIONS|OF)\b")


def index():
    """{region: [storms]} from the script of the page, and the depths of snow that count in each region."""
    t = download(PAGE, RAW / "rsi.html").read_text(encoding="utf-8", errors="replace")
    i = t.index("var rsiStorms = ") + len("var rsiStorms = ")
    storms = json.JSONDecoder().raw_decode(t[i:])[0]
    regions = json.JSONDecoder().raw_decode(t[re.search(r"var regions\s*=\s*", t).end():])[0]
    return storms, {k: v["thresholds"] for k, v in regions.items()}


def counties():
    """County code by (state, name), to place forecast zones that are named after a county."""
    state = {int(g["id"]): g["properties"]["name"] for g in atlas("us-atlas", "states-10m")["objects"]["states"]["geometries"]}
    return {(state.get(int(g["id"]) // 1000, ""), re.sub(r"[^A-Z]", "", g["properties"]["name"].upper())): int(g["id"]) for g in atlas("us-atlas", "counties-10m")["objects"]["counties"]["geometries"]}


def detail(g, code):
    """What Storm Events says about a set of winter rows."""
    e = g.groupby("EPISODE_ID").agg(n=("EVENT_ID", "size"), dead=("dead", "sum"), usd=("usd", "sum"), text=("EPISODE_NARRATIVE", "first"), st=("state", "first"), wfo=("WFO", "first"))
    e = e[e["text"] != ""].assign(w=lambda q: q["dead"] * 40 + q["usd"] / 1e6 + q["n"]).nlargest(7, "w")
    where, order = {}, ["Winter Weather", "Winter Storm", "Heavy Snow", "Lake-Effect Snow", "Sleet", "Blizzard", "Ice Storm"]
    for q in g.sort_values("EVENT_TYPE", key=lambda s: s.map(order.index)).itertuples():
        for part in re.split(r"/|&", q.CZ_NAME.upper()):
            f = code.get((q.state, re.sub(r"[^A-Z]", "", WORDS.sub("", part)))) or code.get((q.state, re.sub(r"[^A-Z]", "", part)))
            if f:
                where[f] = order.index(q.EVENT_TYPE)
    hard = g[(g["dead"] > 0) | (g["usd"] >= 1e6)].sort_values(["dead", "usd"], ascending=False).head(25)
    return {"text": [[q.st, q.wfo.strip(), cut(clean(q.text), 1400)] for q in e.itertuples()], "count": {KINDS[k]: int(v) for k, v in g["EVENT_TYPE"].value_counts().items()}, "where": sorted(where.items()),
            "rows": [[KINDS[q.EVENT_TYPE], q.CZ_NAME.title(), q.state, int(q.dead), round(q.usd)] for q in hard.itertuples()], "dead2": int(g["dead2"].sum())}


def span(a, b):
    return f"{a.day} {a:%B %Y}" if a == b else f"{a.day} to {b.day} {b:%B %Y}" if a.month == b.month else f"{a.day} {a:%B} to {b.day} {b:%B %Y}"


def main():
    storms, inches = index()
    named = {(s["begDate"], s["endDate"]): s for s in json.loads(download(HISTORIC, RAW / "rsi_historic.json").read_text(encoding="utf-8"))["storms"]}
    day = lambda n: pd.to_datetime(str(n), format="%Y%m%d")
    by_storm = {}
    for r in REGIONS:
        for s in storms[r]:
            by_storm.setdefault((s["begDate"], s["endDate"]), {})[r] = s
    whole = {(s["begDate"], s["endDate"]): s for s in storms["national"]}
    w, code = rows("winter"), counties()
    w = w[w["state"].isin(NAMES.values())].copy()
    w["storm"] = -1
    keys = sorted(by_storm)
    # A row belongs to the storm whose days it overlaps, in a state of a region the storm touched. Closest start wins.
    w["off"] = 99.0
    for i, key in enumerate(keys):
        a, b = day(key[0]), day(key[1]) + pd.Timedelta(days=1)
        if b.year < 1996:
            continue
        near = {NAMES[s] for r in by_storm[key] for s in REGIONS[r][1].split()}
        off = (w["b"] - a).abs().dt.total_seconds() / 86400
        hit = (w["b"] <= b) & (w["e"] >= a) & w["state"].isin(near) & (off < w["off"])
        w.loc[hit, ["storm", "off"]] = np.column_stack([np.full(hit.sum(), i), off[hit]])
    events = []
    mine = {i: g for i, g in w[w["storm"] >= 0].groupby("storm")}
    for i, key in enumerate(keys):
        a, b, parts, g = day(key[0]), day(key[1]), by_storm[key], mine.get(i)
        best = max(parts.values(), key=lambda s: (s["category"], s["rsi"]))
        order = sorted(parts, key=lambda r: -parts[r]["rsi"])
        n = whole.get(key, {})
        page = {"regions": [[r, parts[r]["rsi"], parts[r]["category"], [parts[r][f"area{k}"] for k in range(5)], [parts[r][f"pop{k}"] for k in range(5)]] for r in order], "area": n.get("area0"), "pop": n.get("pop0"), "about": clean(named[key]["description"]) if key in named else ""}
        if g is not None:
            page |= detail(g, code)
        events.append({"id": str(key[0]), "t": a, "end": b + pd.Timedelta(days=1), "k": best["category"], "v": best["rsi"], "s": [REGIONS[r][0] for r in order if parts[r]["category"] > 0] or [REGIONS[order[0]][0]], "dead": 0 if g is None else g["dead"].sum(), "hurt": 0 if g is None else g["hurt"].sum(),
                       "usd": 0 if g is None else g["usd"].sum(), "name": named[key]["name"] if key in named else "Snowstorm of " + span(a, b), "page": page})
    # Ice storms that no snowstorm of the index covers: rows in a row of days, with real damage or deaths.
    ice = w[(w["EVENT_TYPE"] == "Ice Storm")].sort_values("b")
    ice["run"] = (ice["b"].diff() > pd.Timedelta(days=1.5)).cumsum()
    for _, g in ice.groupby("run"):
        loose = (g["storm"] < 0).mean()
        if loose < 0.5 or not (g["usd"].sum() >= 5e6 or g["dead"].sum() >= 3 or len(g) >= 40):
            continue
        a, b = g["b"].min(), min(g["e"].max(), g["b"].max() + pd.Timedelta(days=2))
        near = w[(w["b"] >= a - pd.Timedelta(days=1)) & (w["b"] <= b) & w["state"].isin(set(g["state"])) & (w["storm"] < 0)]
        order = g.groupby("state")["usd"].sum().sort_values(ascending=False).index.tolist()
        here = g.loc[g["b"].idxmin(), "lb"].floor("D")               # the day at the place, not in UTC
        there = here + (b.floor("D") - a.floor("D"))
        region = [REGIONS[r][0] for r in REGIONS if {NAMES[s] for s in REGIONS[r][1].split()} & set(order)] or ["West"]
        events.append({"id": f"{a:%Y%m%d}ice", "t": here, "end": here + (b - a.floor("D")), "k": 6, "s": region, "dead": near["dead"].sum(), "hurt": near["hurt"].sum(), "usd": near["usd"].sum(), "name": f"Ice storm of {span(here, there)}, {place(order, '').rstrip(', ')}", "page": {"regions": [], "about": "", **detail(near, code)}})
    twice = {}
    for e in events:                                              # two storms can begin on one day
        twice[e["id"]] = twice.get(e["id"], 0) + 1
        if twice[e["id"]] > 1:
            e["id"] += "abc"[twice[e["id"]] - 1]
    save("winter-storms", events, "NOAA NCEI Regional Snowfall Index and NOAA Storm Events", max(w["b"].max(), day(max(k[1] for k in keys))), inches=inches)
    top = sorted(events, key=lambda e: -(e["k"] if e["k"] < 6 else 0) * 100 - (e.get("v") or 0))
    print("  strongest:", [(e["name"], round(e["v"], 1), e["k"]) for e in top[:5]]); print("  ice storms:", sum(e["k"] == 6 for e in events), [e["name"] for e in events if e["k"] == 6][:6]); print("  by category", pd.Series([e["k"] for e in events]).value_counts().sort_index().to_dict(), "| rows placed", f"{(w['storm'] >= 0).mean():.0%}")


if __name__ == "__main__":
    main()
