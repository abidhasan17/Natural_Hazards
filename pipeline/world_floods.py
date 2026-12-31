"""
Floods worldwide, 1985 to 2023, with the outline of the land they reached.

    python pipeline/tracks.py          # first, for the link from a flood to the cyclone that brought it
    python pipeline/geography.py       # countries and towns
    python pipeline/world_floods.py

From the Global Flood Records of the DFO - Flood Observatory, University of Colorado, released under CC0:
https://floodobservatory.colorado.edu/wiki/FloodRecords, doi:10.5281/zenodo.19288170. The table and the outlines
are read once from the observatory's own interface, with pauses, and kept in raw/dfo/. Delete that folder to read them again.

Deaths and people displaced are what the news had at the time. Clear slips are corrected in
curated/world_flood_fixes.csv, each with the reason, which the page of the flood shows. Tsunamis are left out: they have
their own pages.

On the observatory's site the outlines from report 5136 on sit three reports too far along (seen in December 2026).
The area on file tells which outline belongs to which report, so they are put back here; see belonging().
"""
import html
import json
import re
import time

import numpy as np
import pandas as pd
import requests
import shapely
from shapely.geometry import shape

from common import CURATED, DATA, RAW, write_json
from hazel import Countries
from record import save

WIKI, FOLDER, LAST = "https://floodobservatory.colorado.edu/dfo-wiki/", RAW / "dfo", 2023
FIELDS = "ReportNumber,ReportID,GlideNumber,Country,SubdivisionName,Area,BeginDate,EndDate,Source,NumberOfFatalities,NumberOfDisplaced,MainCause,Severity,Notes"
DEATHS = [1, 10, 100, 1000]                             # lower limits of classes 1 to 4
CAUSES = ["Heavy rain", "Short, violent rain", "Monsoon rain", "Tropical cyclone", "Storm outside the tropics", "Snowmelt", "Ice jam", "Dam or levee", "Storm surge", "Landslide or glacier", "Not on file"]
COUNTRY = {"United States of America": "United States", "Viet Nam": "Vietnam", "Russian Federation": "Russia", "Iran (Islamic Republic of)": "Iran", "United Kingdom of Great Britain and Northern Ireland": "United Kingdom", "Republic of Korea": "South Korea",
           "Democratic People's Republic of Korea": "North Korea", "Bolivia (Plurinational State of)": "Bolivia", "United Republic of Tanzania": "Tanzania", "Venezuela (Bolivarian Republic of)": "Venezuela", "Taiwan (Province of China)": "Taiwan",
           "Democratic Republic of the Congo": "DR Congo", "Syrian Arab Republic": "Syria", "Lao People's Democratic Republic": "Laos", "Côte d’Ivoire": "Côte d'Ivoire", "Republic of Moldova": "Moldova", "State of Palestine": "Palestine",
           "Netherlands (Kingdom of the)": "Netherlands", "Germany Federal Republic": "Germany", "Micronesia (Federated States of)": "Micronesia", "Hong Kong Special Administrative Region": "Hong Kong", "Azores Islands": "Portugal", "Canary Islands": "Spain"}
GONE = {"Soviet Union", "Yugoslavia", "Czechoslovakia", "Serbia Montenegro"}      # the country of today at the middle of the outline instead


def ask(session, path, **p):
    for wait in (2, 6, 20):
        r = session.get(WIKI + path, params=p, timeout=60)
        if r.ok:
            return r.json()
        time.sleep(wait)
    raise SystemExit(f"The flood observatory does not answer: {r.status_code}")


def reports():
    path, s = FOLDER / "reports.json", requests.Session()
    if not path.exists():
        FOLDER.mkdir(parents=True, exist_ok=True)
        rows, more = [], [None] * 1000
        while len(more) == 1000:
            more = ask(s, "index.php", title="Special:CargoExport", tables="FloodReports", fields=FIELDS, **{"order by": "ReportNumber"}, limit=1000, offset=len(rows), format="json")
            rows += more
            time.sleep(1)
        path.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    return pd.DataFrame(json.loads(path.read_text(encoding="utf-8")))


def km2(g):
    """Area on the sphere that has the area of the Earth, with latitudes to match. pi and flat maps would do worse near the poles."""
    e = 0.0818191908426
    q = lambda s: (1 - e * e) * (s / (1 - (e * s) ** 2) - np.log((1 - e * s) / (1 + e * s)) / (2 * e))
    ring = lambda r: abs(np.sum(np.diff(np.radians(np.asarray(r.coords)[:, 0])) * (lambda y: (y[1:] + y[:-1]) / 2)(q(np.sin(np.radians(np.asarray(r.coords)[:, 1]))) / q(1.0)))) * 6371.0072 ** 2
    return sum(ring(p.exterior) - sum(ring(i) for i in p.interiors) for p in shapely.get_parts(g))


def belonging(r, G):
    """The outlines in their right places: at the end of the list the one of report n is filed under n - 3."""
    size, area = {n: km2(g) for n, g in G.items()}, dict(zip(r["ReportNumber"].astype(int), r["Area"]))
    fits = lambda n, k: area[n] and abs(size.get(n + k, 0) / area[n] - 1) < 0.015
    late = [n for n in area if n > 5135]
    here, back = sum(fits(n, 0) for n in late), sum(fits(n, -3) for n in late)
    if back > here:
        print(f"outlines after report 5135: {back} of {len(late)} have the area of the report three further on, {here} that of their own; moved back")
        G = {n: G[m] for n in area if (m := n - 3 if n > 5135 else n) in G and not 5132 < n < 5136}
    return G, {n for n in G if fits(n, 0 if n < 5133 or back <= here else -3)}


def outlines(numbers):
    """Report number -> the land it reached, as the observatory drew it."""
    path, s = FOLDER / "outlines.json", requests.Session()
    have = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    want = [n for n in numbers if str(n) not in have]
    for k in range(0, len(want), 50):
        got = ask(s, "api.php", action="query", titles="|".join(f"GeoJson:FloodReport-{n:06d}" for n in want[k:k + 50]), prop="revisions", rvprop="content", rvslots="main", format="json", formatversion="2")
        for p in got["query"]["pages"]:
            have[str(int(p["title"].rsplit("-", 1)[1]))] = None if p.get("missing") else p["revisions"][0]["slots"]["main"]["content"]
        time.sleep(0.4)
    if want:
        path.write_text(json.dumps(have), encoding="utf-8")
    out = {}
    for n in numbers:
        if have.get(str(n)):
            J = json.loads(have[str(n)])
            parts = [shape(f["geometry"]) for f in J.get("features") or [J] if f.get("geometry")]
            g = shapely.union_all([p if p.is_valid else shapely.make_valid(p) for p in parts])
            g = shapely.multipolygons([p for p in shapely.get_parts(g) if p.geom_type == "Polygon"] or [p for q in shapely.get_parts(g) for p in shapely.get_parts(q) if p.geom_type == "Polygon"])
            if not g.is_empty:
                out[n] = g
    return out


def cause(text, notes):
    """The observatory's many spellings, sorted into eleven kinds."""
    t = "" if text in (None, 0, "0") or text != text else str(text).lower()
    if not t:
        t = str(notes).lower() if isinstance(notes, str) else ""
    has = lambda *w: any(q in t for q in w)
    if has("tsunami"):
        return -1
    if has("tropical", "typhoon", "hurricane", "cylone", "tropial") and "extra" not in t or re.search(r"\bcyclone\b", t) and "extra" not in t:
        return 3
    if has("dam ", "dam/", "dam-", "levee", "levy") or t.endswith("dam"):
        return 7
    if has("avalan", "landslide", "glaci"):
        return 9
    if has("surge", "tide", "tidal"):
        return 8
    if has("extra-tropical", "winter storm", "storm "):
        return 4
    if has("ice jam"):
        return 6
    if has("snow"):
        return 5
    if has("mons", "monoon", "season"):
        return 2
    if has("torr"):
        return 1
    return 0 if has("rain", "ran", "flash", "flood") else 10


def storms(first):
    """Every position of every cyclone since `first`: storm id, name, time, place, wind."""
    need = ["SID", "NAME", "ISO_TIME", "LAT", "LON", "USA_WIND", "WMO_WIND"]
    t = pd.read_csv(RAW / "ibtracs.ALL.v04r01.csv", usecols=need, skiprows=[1], keep_default_na=False, low_memory=False)
    t["t"] = pd.to_datetime(t["ISO_TIME"])
    known = set(json.loads((DATA / "storms.json").read_text(encoding="utf-8"))["columns"]["sid"])         # storms with a page of their own
    t = t[(t["t"] >= first) & t["SID"].isin(known)].copy()
    t["kt"] = pd.to_numeric(t["USA_WIND"].str.strip(), errors="coerce").fillna(pd.to_numeric(t["WMO_WIND"].str.strip(), errors="coerce")).fillna(0)
    t["LAT"], t["LON"] = t["LAT"].astype(float), (t["LON"].astype(float) + 180) % 360 - 180
    return t.sort_values("t").reset_index(drop=True)


def bringer(T, clock, g, begin, end, said):
    """The cyclone that brought a flood: the one named in the record, else the strongest that came within 250 km at the time."""
    a, b = np.searchsorted(clock, np.datetime64(begin - pd.Timedelta(days=4))), np.searchsorted(clock, np.datetime64(min(end, begin + pd.Timedelta(days=12)) + pd.Timedelta(days=1)))
    q = T.iloc[a:b]
    w, s, e, n = g.bounds
    q = q[(q["LAT"] > s - 12) & (q["LAT"] < n + 12) & (q["LON"] > w - 14) & (q["LON"] < e + 14)]
    if q.empty:
        return None
    far = shapely.distance(g, shapely.points(q["LON"].to_numpy(), q["LAT"].to_numpy()))
    q = q.assign(far=far)
    named = q[[len(x) > 2 and x not in ("NOT_NAMED", "UNNAMED") and any(p.lower() in said for p in x.split(":")) for x in q["NAME"]]]
    pool = named[named["far"] < 9] if len(named) else q[q["far"] < 2.3]
    if pool.empty:
        return None
    best = pool.sort_values(["kt", "far"], ascending=[False, True]).iloc[0]
    close = pool[(pool["far"] < 1) & (pool["kt"] >= 34)]["SID"].unique()
    return best["SID"], best["NAME"], len(named) > 0 or list(close) == [best["SID"]]             # sure: named, or the only one that came close


def rings(g):
    """The outline with a point every few kilometers, in hundredths of a degree, each ring as first point and steps."""
    w, s, e, n = g.bounds
    slim = g.simplify(min(0.08, max(0.004, max(e - w, n - s) / 260)), preserve_topology=True)
    out = []
    for p in sorted(shapely.get_parts(slim), key=lambda p: -p.area)[:24]:
        for r in [p.exterior, *p.interiors]:
            q = np.round(np.asarray(r.coords)[:, :2] * 100).astype(int)
            q = q[np.r_[True, (np.diff(q, axis=0) != 0).any(axis=1)]]
            if len(q) > 3:
                out.append(np.vstack([q[:1], np.diff(q, axis=0)]).ravel().tolist())
    return out


def towns():
    """Places of 1,000 people or more: name, position, people."""
    rows = [l.split("\t") for l in (RAW / "atlas" / "cities1000.txt").read_text(encoding="utf-8").splitlines()]
    rows = [c for c in rows if len(c) > 14 and c[7] not in ("PPLX", "PPLH", "PPLQ")]
    plain = str.maketrans("āīūēōĀĪŪĒŌ", "aiueoAIUEO")
    return [c[1].translate(plain) for c in rows], np.array([float(c[5]) for c in rows]), np.array([float(c[4]) for c in rows]), np.array([int(c[14] or 0) for c in rows])


def main():
    r = reports()
    r["b"], r["e"] = pd.to_datetime(r["BeginDate"]), pd.to_datetime(r["EndDate"])
    G, own = belonging(r, outlines([int(n) for n in r["ReportNumber"]]))
    r = r[r["b"].dt.year <= LAST]
    L, T = Countries(), storms(r["b"].min() - pd.Timedelta(days=10))
    ground = {}
    for land, p in zip(L.names, L.shapes):
        ground.setdefault(land, []).append(p)
    ground = {k: shapely.STRtree(v) for k, v in ground.items()}
    away = lambda g, land: min((float(d[0]) for sh in (0, 360, -360) if len(d := ground[land].query_nearest(shapely.transform(g, lambda c: c + [sh, 0]), return_distance=True, all_matches=False)[1])), default=99.0) if land in ground else 0.0
    clock, fixes = T["t"].to_numpy(), pd.read_csv(CURATED / "world_flood_fixes.csv", dtype=str, keep_default_na=False)
    known = pd.read_csv(CURATED / "world_flood_names.csv", dtype=str, keep_default_na=False).set_index("report")["name"].to_dict()
    skip = set(fixes[fixes["field"] == "skip"]["report"])
    name, x, y, people = towns()
    tree = shapely.STRtree(shapely.points(x, y))
    events, waves, linked, moved, lost = [], 0, 0, 0, 0
    for q in r.itertuples():
        n, notes = int(q.ReportNumber), q.Notes if isinstance(q.Notes, str) else ""
        g, why = G.get(n), cause(q.MainCause, notes)
        if why < 0 or n == 2604:                         # 2604: the Indian Ocean tsunami, on file as a tidal surge
            waves += 1
            continue
        if str(n) in skip:
            continue
        dead, out, begin, end, say = int(q.NumberOfFatalities), int(q.NumberOfDisplaced), q.b, q.e, []
        for f in fixes[fixes["report"] == str(n)].itertuples():
            if f.field == "dead":
                dead = int(f.value) if f.value else None
            elif f.field == "out":
                out = int(f.value) if f.value else None
            elif f.field == "begin":
                begin = pd.Timestamp(f.value)
            elif f.field == "cause":
                why = int(f.value)
            if f.why:
                say.append([f.why, f.source])
        lands = list(dict.fromkeys(COUNTRY.get(c, c) for c in (html.unescape(re.sub(r"\s+", " ", c)).strip() for c in q.Country) if c))
        mid = None
        if g is not None:
            mid = g.centroid if g.contains(g.centroid) else g.representative_point()
            there = L.at(mid.x, mid.y, 4)
            lands = list(dict.fromkeys(there or c if c in GONE else c for c in lands))
            if lands and min(away(g, c) for c in lands) > 1 and there not in ("South Sudan", "Somaliland"):
                if n in own:                             # the outline has the very area on file: then the country is what is wrong
                    if {there, *lands} != {"DR Congo", "Congo"}:
                        say.append([f"The record names {' and '.join(lands[:2])} only. The outline, which has the area on file, lies in {there or 'the sea'}.", ""])
                    lands = [there] if there == "DR Congo" else [there, *lands] if there else lands
                    moved += 1
                else:
                    say.append([f"The outline on file lies in {there or 'the sea'}, far from here, so it is left out.", ""])
                    g = mid = None
                    lost += 1
        lands = lands or ["Not on file"]
        page, title, town = {"days": int((end - begin).days) + 1}, "", ""
        if g is not None:
            inside = tree.query(g, predicate="contains")
            big = [j for j in inside[np.argsort(-people[inside])][:40] if L.at(x[j], y[j], 0.5) in lands][:6]
            if big:
                page["towns"] = [[name[j], round(y[j] * 100), round(x[j] * 100), int(people[j])] for j in big]
                town = name[big[0]]
            else:
                j = tree.query_nearest(mid, max_distance=1.5)
                town = f"near {name[j[0]]}" if len(j) else ""
            page["g"] = rings(g)
            if q.Area and not 0.5 < km2(g) / q.Area < 2:
                page["drawn"] = round(km2(g))
        zone = g if g is not None else shapely.union_all([p for c in lands if c in ground for p in ground[c].geometries]) if any(c in ground for c in lands) else None
        if why == 3 and zone is not None:
            hit = bringer(T, clock, zone, begin, end, f"{q.MainCause} {notes}".lower())
            if hit:
                storm = "" if hit[1] in ("NOT_NAMED", "UNNAMED") else hit[1].split(":")[0].title()
                page["storm"] = [hit[0], storm, int(hit[2])]
                linked += 1
                title = storm if hit[2] else ""
        text = "" if q.MainCause in (None, 0, "0") else re.sub(r"\s+", " ", html.unescape(str(q.MainCause))).strip()
        if text and text.lower() not in ("heavy rain", "torrential rain", "tropical cyclone", "monsoonal rain", "snowmelt", "rain and snowmelt", "tidal surge", "extra-tropical cyclone"):
            page["cause"] = text
        if notes and not notes.lower().startswith("and "):
            page["note"] = notes.strip()
        if isinstance(q.GlideNumber, str) and q.GlideNumber.strip():
            page["glide"] = q.GlideNumber.strip()
        if say:
            page["fix"] = say
        where = " and ".join(lands[:2]) if len(lands) < 3 else f"{lands[0]} and neighbors"
        events.append({"id": n, "t": begin, "end": end + pd.Timedelta(days=1), "a": mid.y if mid else None, "o": mid.x if mid else None, "k": -1 if dead is None else sum(dead >= d for d in DEATHS), "s": lands, "dead": dead or 0, "name": known.get(str(n)) or (f"{title}, {where}" if title else f"{where}, {begin:%B %Y}"),
                       "town": town, "v": out, "out": out or 0, "area": round(q.Area or 0), "cause": why, "sev": {1: 1, 1.5: 2, 2: 3}.get(q.Severity, 0), "page": page})
    events.sort(key=lambda e: (e["t"], str(e["id"])))
    save("world-floods", events, "DFO - Flood Observatory, Global Flood Records 0.9.0", f"{LAST}-12-31", causes=CAUSES, cause=[e["cause"] for e in events], area=[e["area"] for e in events], sev=[e["sev"] for e in events], town=[e["town"] for e in events])
    # for the pages of the cyclones: the floods each of them brought
    by = {}
    for e in events:
        if e["page"].get("storm", [0, 0, 0])[2]:
            by.setdefault(e["page"]["storm"][0], []).append([e["id"], " and ".join(e["s"][:2]) if len(e["s"]) < 3 else f"{e['s'][0]} and neighbors", -1 if e["k"] < 0 else e["dead"], e["out"]])
    write_json(DATA / "storm-floods.json", by)
    print(len(by), "cyclones with a flood of their own;", waves, "tsunamis and", len(skip), "doubles left out;", sum(e["cause"] == 3 for e in events), "floods by tropical cyclones,", linked, "linked to their storm;", fixes["report"].nunique(), "reports corrected;", moved, "with the country of their outline,", lost, "without their outline")
    show = lambda e: (e["id"], e["name"], str(e["t"])[:10], e["dead"], e["out"], e["area"], e["town"])
    for title, key in (("deadliest", "dead"), ("most displaced", "out"), ("largest", "area")):
        print(title, *[show(e) for e in sorted(events, key=lambda e: -e[key])[:16]], sep="\n   ")


if __name__ == "__main__":
    main()
