"""
Earthquakes worldwide since 1900: magnitude 6 or more, and smaller ones that did harm.

    python pipeline/quakes.py

  1. USGS catalog (ComCat): time, place, depth and magnitude of every earthquake of magnitude 6 or more.
  2. NOAA NCEI significant earthquakes: deaths, injuries, houses and damage. Joined by time and place; an
     entry without a partner is kept when somebody died, houses fell or the damage was more than limited.
Shaking, reports and aftershocks are not stored: the page of an earthquake reads them from USGS.
"""
import json
import re

import numpy as np
import pandas as pd

from common import CURATED, RAW, download
from hazel import Countries, database, place, waves
from record import save

USGS = "https://earthquake.usgs.gov/fdsnws/event/1/query?format=csv&minmagnitude=6&orderby=time-asc"
SPANS = {"1900": "&starttime=1900-01-01&endtime=1973-01-01", "1973": "&starttime=1973-01-01&endtime=2005-01-01", "2005": "&starttime=2005-01-01"}
SIZE = [6, 6.5, 7, 7.5, 8, 8.5]                 # lower limits of classes 1 to 6


def catalog():
    u = pd.concat([pd.read_csv(download(USGS + q, RAW / f"usgs_quakes_{k}.csv")) for k, q in SPANS.items()])
    u = u[u["type"] == "earthquake"].drop_duplicates("id")
    u["t"] = pd.to_datetime(u["time"], utc=True, format="ISO8601").dt.tz_localize(None)
    return u.sort_values("t").reset_index(drop=True)


def partners(n, u):
    """Row of the USGS catalog for each NOAA entry, or -1."""
    T, la, lo, mag = u["t"].to_numpy(), u["latitude"].to_numpy(), u["longitude"].to_numpy(), u["mag"].to_numpy()
    out, used = [], {}
    for q in n.itertuples():
        exact = q.hour == q.hour and q.minute == q.minute
        if q.month != q.month or q.day != q.day or q.latitude != q.latitude:
            out.append(-1)
            continue
        t = pd.Timestamp(year=int(q.year), month=int(q.month), day=int(q.day), hour=int(q.hour) if q.hour == q.hour else 12, minute=int(q.minute) if exact else 0)
        w = pd.Timedelta(minutes=4) if exact else pd.Timedelta(hours=14)
        k = np.arange(*np.searchsorted(T, [np.datetime64(t - w), np.datetime64(t + w)]))
        d = 111.2 * np.hypot(la[k] - q.latitude, ((lo[k] - q.longitude + 180) % 360 - 180) * np.cos(np.radians(q.latitude)))
        ok = (d < 300) & ((np.abs(mag[k] - q.eqMagnitude) < 0.9) | (q.eqMagnitude != q.eqMagnitude))
        j = int(k[ok][d[ok].argmin()]) if ok.any() else -1
        if j in used:
            j = -1
        used[j] = True
        out.append(j)
    return out


def main():
    u, n, land, sea = catalog(), database("quakes"), Countries(), waves()
    n["u"] = partners(n, u)
    num = lambda q, k: 0 if (v := getattr(q, k, None)) is None or v != v else float(v)
    events = []

    def harm(q):
        page = {"at": place(q.locationName, 4), "mmi": num(q, "intensity"), "houses": [num(q, "housesDestroyedTotal"), num(q, "housesDamagedTotal")], "missing": num(q, "missingTotal"), "tsunami": int(num(q, "tsunamiEventId")) if num(q, "tsunamiEventId") in sea else 0, "volcano": int(num(q, "volcanoEventId")),
                "grade": [int(num(q, "deathsAmountOrderTotal")), int(num(q, "damageAmountOrderTotal")), int(num(q, "housesDestroyedAmountOrderTotal"))]}
        page = {k: [int(x) for x in v] if isinstance(v, list) else int(v) if isinstance(v, float) else v for k, v in page.items()}
        return {k: v for k, v in page.items() if v and v != [0, 0] and v != [0, 0, 0]}

    named = {q.u: q for q in n.itertuples() if q.u >= 0}
    known = pd.read_csv(CURATED / "quake_names.csv").set_index("id")["name"].to_dict()
    for i, r in enumerate(u.itertuples()):
        q = named.get(i)
        dead = num(q, "deathsTotal") if q else 0
        said = r.place if isinstance(r.place, str) else ""
        name = re.sub(r"\s+", " ", re.sub(r"^The (?=\d{4})", "", said)).strip()
        if q and dead >= 50 and "quake" not in name.lower():
            name = place(q.locationName)
        name = known.get(r.id, name[:1].upper() + name[1:])
        events.append({"id": r.id, "t": r.t, "a": r.latitude, "o": r.longitude, "k": sum(r.mag >= s for s in SIZE), "v": r.mag, "depth": None if r.depth != r.depth else round(r.depth), "s": [land.at(r.longitude, r.latitude) or "Open ocean"], "dead": dead,
                       "hurt": num(q, "injuriesTotal") if q else 0, "usd": num(q, "damageMillionsDollarsTotal") * 1e6 if q else 0, "name": name, "page": harm(q) if q else None})
    link = {int(q.id): u["id"].iloc[q.u] for q in named.values()}         # NOAA's number -> address on the site, for the tsunami pages
    lone = 0
    for q in n[n["u"] < 0].itertuples():
        if not (num(q, "deathsTotal") or num(q, "housesDestroyedTotal") or num(q, "damageAmountOrderTotal") >= 2 or num(q, "deathsAmountOrderTotal")):
            continue
        has = lambda k: getattr(q, k) == getattr(q, k)
        t = pd.Timestamp(year=int(q.year), month=int(q.month) if has("month") else 1, day=int(q.day) if has("day") else 1, hour=int(q.hour) if has("hour") else 0, minute=int(q.minute) if has("minute") else 0)
        x, y, m = q.longitude, q.latitude, q.eqMagnitude
        events.append({"id": f"n{q.id}", "t": t, "loose": 0 if has("day") else 1 if has("month") else 2, "a": y if y == y else None, "o": x if x == x else None, "k": -1 if m != m else sum(m >= s for s in SIZE), "v": None if m != m else m, "depth": None if q.eqDepth != q.eqDepth else round(q.eqDepth),
                       "s": [land.at(x, y) or "Open ocean"] if x == x and y == y else [place(q.country, 1)], "dead": num(q, "deathsTotal"), "hurt": num(q, "injuriesTotal"), "usd": num(q, "damageMillionsDollarsTotal") * 1e6, "name": place(q.locationName), "page": harm(q)})
        link[int(q.id)] = f"n{q.id}"
        lone += 1
    events.sort(key=lambda e: (e["t"], str(e["id"])))
    save("earthquakes", events, "USGS ComCat, NOAA NCEI Global Significant Earthquake Database", max(e["t"] for e in events), depth=[e["depth"] for e in events])
    (RAW / "quake_links.json").write_text(json.dumps(link))
    print(f"{len(u)} of USGS, {int((n['u'] >= 0).sum())} joined with NOAA, {lone} only in NOAA's list")
    big = n[(n["eqMagnitude"] >= 6.1)]
    print(f"joined of NOAA's magnitude 6.1 and more: {(big['u'] >= 0).mean():.1%}")
    show = lambda e: (e["id"], e["name"], e["v"], str(e["t"])[:10], e["s"][0], int(e["dead"]), f"{e['usd'] / 1e9:.1f} B")
    for title, key in (("deadliest", "dead"), ("costliest", "usd"), ("strongest", "v")):
        print(title, *[show(e) for e in sorted(events, key=lambda e: -(e[key] or 0))[:16]], sep="\n   ")


if __name__ == "__main__":
    main()
