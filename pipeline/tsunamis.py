"""
Tsunamis worldwide since 1700, with the heights measured where they came ashore.

    python pipeline/quakes.py       # first, for the links between the two
    python pipeline/tsunamis.py

From NOAA NCEI's Global Historical Tsunami Database. Kept are the entries it calls probable or definite
(validity 3 and 4). Deaths and damage are those of the wave alone, not of the earthquake before it.
"""
import json
import re

import numpy as np
import pandas as pd

from common import CURATED, RAW
from hazel import Countries, database, place, words
from record import save

FIRST = 1700
SIZE = [0.5, 2, 5, 15]                                  # highest water in meters, lower limits of classes 1 to 4
CAUSE = {1: "Earthquake", 2: "Probably an earthquake", 3: "Earthquake and landslide", 4: "Volcano and earthquake", 5: "Volcano, earthquake and landslide", 6: "Volcano", 7: "Volcano and landslide", 8: "Landslide", 9: "Weather", 10: "Explosion"}


SIDE = {"N": "north", "S": "south", "E": "east", "W": "west", "NE": "northeast", "NW": "northwest", "SE": "southeast", "SW": "southwest"}
STATE = {"AK": "Alaska", "HI": "Hawaii", "CA": "California", "WA": "Washington", "OR": "Oregon", "BC": "British Columbia", "PR": "Puerto Rico", "ME": "Maine", "NY": "New York", "NJ": "New Jersey", "FL": "Florida", "MA": "Massachusetts", "RI": "Rhode Island", "VA": "Virginia", "MI": "Michigan", "IL": "Illinois", "OH": "Ohio"}


def where(country, location):
    """('CHILE', 'NORTHERN CHILE') -> 'Northern Chile'; ('USA', 'YAKUTAT BAY, AK') -> 'Yakutat Bay, Alaska'"""
    land = re.sub(r"(,? usa territory| \(.*\))$", "", words(country), flags=re.I) if isinstance(country, str) else ""
    parts = []
    for b in re.split(r"[,:;]", location if isinstance(location, str) else ""):
        b = b.strip(" .")
        if not b or b in SIDE:
            continue
        b = STATE.get(b) or words(b)
        b = re.sub(r"^Off (?:the )?([NSEW]{1,2})\.? Coast of", lambda m: SIDE[m.group(1).upper()].capitalize() + " of", b, flags=re.I)
        b = re.sub(r"^((?:Off )?)([NSEW]{1,2})\.? (?=\w)", lambda m: m.group(1) + (SIDE[m.group(2).upper()].capitalize() if not m.group(1) else SIDE[m.group(2).upper()]) + " ", b, flags=re.I)
        parts.append(b)
    parts = list(dict.fromkeys(parts))
    if len(parts) > 2:
        parts = [parts[0], parts[-1]]
    if land and land != "United States" and not any(land in p for p in parts) or not parts:
        parts.append(land)
    return ", ".join(parts)


def main():
    t, r, land = database("tsunamis"), database("runups"), Countries()
    t = t[(t["eventValidity"] >= 3) & (t["year"] >= FIRST)]
    links = json.loads((RAW / "quake_links.json").read_text())
    known = pd.read_csv(CURATED / "tsunami_names.csv").set_index("id")["name"].to_dict()
    r = r[(r["doubtful"] == "n") & r["latitude"].notna() & r["runupHt"].notna()].copy()
    r["minutes"] = r["travHours"].fillna(0) * 60 + r["travMins"].fillna(0)
    r.loc[r["travMins"].isna(), "minutes"] = 0
    by = {k: g for k, g in r.groupby("tsunamiEventId")}
    num = lambda q, k: 0 if (v := getattr(q, k, None)) is None or v != v else float(v)
    events = []
    for q in t.itertuples():
        has = lambda k: getattr(q, k) == getattr(q, k)
        when = pd.Timestamp(year=int(q.year), month=int(q.month) if has("month") else 1, day=int(q.day) if has("month") and has("day") else 1, hour=int(q.hour) if has("hour") else 0, minute=int(q.minute) if has("minute") else 0)
        g, x, y, high = by.get(q.id), q.longitude, q.latitude, num(q, "maxWaterHeight") or None
        page = {"cause": CAUSE.get(int(num(q, "causeCode")), ""), "mag": num(q, "eqMagnitude"), "quake": links.get(str(int(num(q, "earthquakeEventId"))), ""), "houses": int(num(q, "housesDestroyed")), "grade": [int(num(q, "deathsAmountOrder")), int(num(q, "damageAmountOrder"))], "missing": int(num(q, "missing")), "volcano": int(num(q, "volcanoEventId")), "n": int(num(q, "numRunups"))}
        if g is not None:
            g = g.sort_values("runupHt", ascending=False)
            if high is None or g["runupHt"].iloc[0] > high:
                high = float(g["runupHt"].iloc[0])
            # For the map: the highest water in each tenth of a degree, the rest of the coast thinned out.
            spot = g.assign(a=(g["latitude"] * 10).round(), o=(g["longitude"] * 10).round()).drop_duplicates(["a", "o"]).head(900)
            page["r"] = [[round(p.latitude * 100), round(p.longitude * 100), round(p.runupHt * 100), round(p.minutes)] for p in spot.itertuples()]
            name = lambda p: where(p.country, p.locationName)
            top = [p for p in g.drop_duplicates("locationName").head(14).itertuples()] + [p for p in g[g["deaths"] > 0].sort_values("deaths", ascending=False).drop_duplicates("locationName").head(10).itertuples()]
            seen, rows = set(), []
            for p in top:
                if p.id not in seen:
                    seen.add(p.id)
                    rows.append([name(p), round(p.runupHt, 2), round(p.distFromSource) if p.distFromSource == p.distFromSource else None, round(p.minutes), int(p.deaths) if p.deaths == p.deaths else 0])
            page["top"] = rows
            clock = g[(g["minutes"] > 30) & (g["distFromSource"] > 200)].sort_values("runupHt", ascending=False).drop_duplicates("locationName")
            clock = clock.groupby(clock["minutes"] // 60).head(2).head(30).sort_values("minutes")      # two places for each hour
            page["clock"] = [[name(p), round(p.latitude * 100), round(p.longitude * 100), round(p.minutes), round(p.runupHt, 2)] for p in clock.itertuples()]
        title = known.get(int(q.id)) or where(q.country, q.locationName)
        events.append({"id": int(q.id), "t": when, "loose": 0 if has("month") and has("day") else 1 if has("month") else 2, "a": y if y == y else None, "o": x if x == x else None, "k": -1 if high is None else sum(high >= s for s in SIZE), "v": high,
                       "s": [land.at(x, y, 4) or "Open ocean"] if x == x and y == y else [place(q.country, 1)], "dead": num(q, "deaths"), "hurt": num(q, "injuries"), "usd": num(q, "damageMillionsDollars") * 1e6, "name": title, "cause": int(num(q, "causeCode")), "page": {k: v for k, v in page.items() if v and v != [0, 0]}})
    events.sort(key=lambda e: (e["t"], str(e["id"])))
    save("tsunamis", events, "NOAA NCEI Global Historical Tsunami Database", max(e["t"] for e in events), cause=[e["cause"] for e in events])
    show = lambda e: (e["id"], e["name"], e["v"], str(e["t"])[:10], e["s"][0], int(e["dead"]))
    for title, key in (("deadliest", "dead"), ("highest", "v")):
        print(title, *[show(e) for e in sorted(events, key=lambda e: -(e[key] or 0))[:26]], sep="\n   ")
    print("with a map of heights", sum("r" in e["page"] for e in events), "| linked to an earthquake", sum("quake" in e["page"] for e in events))


if __name__ == "__main__":
    main()
