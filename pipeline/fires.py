"""
Wildfires of 1,000 acres or more in the United States: outlines, dates, causes, deaths and losses.

    python pipeline/storm_events.py    # first
    python pipeline/fires.py

  1. National Interagency Fire Center: outlines of past fires (1910 to 2024) and of recent ones (from 2021).
     Several agencies map the same fire, so outlines of one year that lie on top of each other become one.
  2. The interagency list of incidents, from 2014: day of discovery, cause, cost of fighting the fire.
  3. The national situation reports, 2004 to 2025: the first day a fire was reported, for fires without 2.
  4. NOAA Storm Events since 1996: deaths, injuries, damage, the story, and gusts measured in those days.
     Its reports have no position. They are joined by the fire's name in the text, in the same state and year.
Older fires often have no date beyond the year.
"""
import json
import re
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd
import requests
import shapely
from shapely.geometry import MultiPolygon, Point, Polygon

from common import CURATED, DATA, RAW
from floods import rows
from record import cut, save
from tornadoes import clean

SERVICE = "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/"
LAYERS = {
    "geo_old": ("InterAgencyFirePerimeterHistory_All_Years_View", "GIS_ACRES >= 1000 AND FIRE_YEAR_INT >= 1900 AND FIRE_YEAR_INT < 2020", "OBJECTID,IRWINID,INCIDENT,GIS_ACRES,DATE_CUR,FIRE_YEAR_INT,UNIT_ID,AGENCY,FEATURE_CA,SOURCE"),
    "geo_2020": ("InterAgencyFirePerimeterHistory_2020s_Read_Only", "GIS_ACRES >= 1000", "OBJECTID,IRWINID,INCIDENT,GIS_ACRES,DATE_CUR,FIRE_YEAR_INT,UNIT_ID,AGENCY,FEATURE_CA,SOURCE"),
    "geo_new": ("WFIGS_Interagency_Perimeters", "poly_GISAcres >= 1000", "OBJECTID,poly_IncidentName,poly_FeatureCategory,poly_GISAcres,poly_PolygonDateTime,poly_IRWINID,attr_IncidentName,attr_FireDiscoveryDateTime,attr_IncidentSize,attr_POOState,attr_IncidentTypeCategory,attr_IrwinID"),
    "incidents_xy": ("WFIGS_Incident_Locations", "IncidentTypeCategory = 'WF' AND IncidentSize >= 1000", "OBJECTID,IrwinID,IncidentName,FireDiscoveryDateTime,ContainmentDateTime,FireOutDateTime,IncidentSize,FinalAcres,POOState,POOCounty,EstimatedCostToDate,EstimatedFinalCost,FireCause,FireCauseGeneral,IsCpxChild,CpxName"),
    "imsr": ("IMSR_Incident_Locations_View_Final_Occurrence_Historical", "size >= 300", "OBJECTID,fire_name,initial_imsr_date,size,IrwinID,post_year,latitude,longitude"),
}
SIZE = [5e3, 25e3, 1e5, 5e5]                    # acres, lower limits of classes 1 to 4
FIRST = 1910
WHO = {"FIRE", "COMPLEX", "WILDFIRE", "WF", "WFU", "RX", "THE"}
MPH = 1.15078
TYPED = {"117C35A0-AC83-4A49-9A72-7528261653F5": 13500}              # Mile 31, Florida 2023: 135,000 acres in the list, 13,500 in the report of the weather office
RENAME = {"HARRIS 2": "Harris", "CERRO GRAN": "Cerro Grande"}         # as the fires are known, not as the files have them
COMMON = set("COUNTY VALLEY MOUNTAIN MOUNTAINS RIVER CREEK CANYON LAKE NORTH SOUTH EAST WEST CENTRAL SPRINGS RANCH STATE FOREST HIGHWAY RIDGE COLUMBIA HILLS BRUSH GRASS POWER LINE POWERLINE LIGHTNING SUMMIT DESERT PARK MESA RIVERSIDE LAGUNA TRACE WINDY TRAIL ROCKY SAGE BLACK WHITE GREEN SMOKE FLAT CROSSING MILE BORDER CENTER HORSE WATER STATION RAILROAD AIRPORT CORNER MEADOW INTERSTATE SUNSET DIVIDE GRAND POINT INDIAN SIERRA CLEAR ANTELOPE CARSON STORM CAMP TEXAS".split())


# ---- fetching ----------------------------------------------------------------------------------------------
def ask(layer, **p):
    for wait in (1, 3, 9, 27):
        try:
            j = requests.post(f"{SERVICE}{layer}/FeatureServer/0/query", data={"f": "json", **p}, timeout=100).json()
            if "error" not in j:
                return j
        except (requests.RequestException, ValueError):
            pass
        time.sleep(wait)
    raise SystemExit(f"{layer} does not answer")


def layer(key):
    """All features of a layer, kept in raw/. Outlines come thinned to about 100 m."""
    path = RAW / f"fires_{key}.json"
    if not path.exists():
        name, where, fields = LAYERS[key]
        ids = sorted(ask(name, where=where, returnIdsOnly="true")["objectIds"])
        parts = [",".join(map(str, ids[k:k + 250])) for k in range(0, len(ids), 250)]
        with ThreadPoolExecutor(8) as pool:
            got = list(pool.map(lambda q: ask(name, objectIds=q, outFields=fields, returnGeometry="true", outSR=4326, maxAllowableOffset=0.0009, geometryPrecision=4)["features"], parts))
        path.write_text(json.dumps([f for some in got for f in some]))
    return json.loads(path.read_text())


# ---- names and shapes ----------------------------------------------------------------------------------------
def plain(name):
    """'CAMP FIRE' and 'Camp' are the same fire: letters and digits only, without the word fire."""
    words = re.sub(r"[^A-Z0-9 ]+", " ", str(name or "").upper().replace("&", " AND ")).split()
    return " ".join(w for w in words if w not in WHO)


def bare(name):
    """Dispatch numbers and the like are not part of a name: '0433 BREWER', 'BOXCAR 0410 RN', 'OKS - Starbuck'."""
    return re.sub(r"^(OKS\s*-\s*|0\d{3}\s+(?=[A-Za-z]))|\s+\d{4}\s+RN$", "", str(name or "").strip())


def nameless(p):
    return not p or not re.search(r"[A-Z]{3}|\d", p) or bool(re.match(r"^(UNNAMED|UNKNOWN|NO NAME|NONE|N A|NOT NAMED|UNK|NULL|NEW|FIRE \d+|\d{1,4})\b", p))


def nice(name):
    """Capitals of the files to normal case; 'fire' or 'complex' at the end."""
    s = re.sub(r"\s+", " ", re.sub(r"\s*\(.*?\)\s*", " ", str(name))).strip(" .-")
    s = " ".join(w if re.search(r"[a-z]", w) or (re.search(r"\d", w) and len(w) < 6) or w in {"BLM", "II", "III", "IV", "NW", "SW", "NE", "SE"} else w.capitalize() for w in s.split())
    s = re.sub(r"\bMc([a-z])", lambda m: "Mc" + m.group(1).upper(), re.sub(r"\b(Of|The|And|At|On|In)\b", lambda m: m.group(1).lower(), s))
    s = re.sub(r"\s+(fire|wildfire|wf|fires)$", "", s[:1].upper() + s[1:], flags=re.I)
    return re.sub(r"\bcomplex$", "complex", s, flags=re.I) if re.search(r"complex$", s, re.I) else s + " fire"


def shape(rings):
    """Outer rings of an Esri polygon; holes do not matter here."""
    out = []
    for r in rings or []:
        if len(r) > 3:
            p = Polygon(r)
            if not p.is_valid:
                p = p.buffer(0)
            if p.area > 0 and not p.is_empty:
                out += list(p.geoms) if isinstance(p, MultiPolygon) else [p]
    return shapely.union_all(out) if out else None


class Counties:
    """County and state of a point, from the Census outlines the website uses."""

    def __init__(self):
        t = json.loads((DATA / "map-county-shapes.json").read_text())
        (kx, ky), (tx, ty) = t["transform"]["scale"], t["transform"]["translate"]
        arcs = [np.cumsum(np.array(a), axis=0) * [kx, ky] + [tx, ty] for a in t["arcs"]]
        line = lambda ids: np.concatenate([(arcs[~i][::-1] if i < 0 else arcs[i])[0 if k == 0 else 1:] for k, i in enumerate(ids)])
        self.codes, polys = [], []
        for g in next(iter(t["objects"].values()))["geometries"]:
            for part in ([g["arcs"]] if g["type"] == "Polygon" else g.get("arcs") or []):
                ring = line(part[0])
                if len(ring) > 3:
                    self.codes.append(int(g["id"]))
                    polys.append(Polygon(ring).buffer(0))
        self.tree = shapely.STRtree(polys)
        st = pd.read_csv(CURATED / "states.csv")
        self.state = dict(zip(st["fips"], st["name"]))

    def at(self, x, y):
        return self.codes[int(self.tree.nearest(Point(x, y)))]


# ---- one entry per fire ----------------------------------------------------------------------------------------
def outlines():
    """Every outline as one dict: year, name, acres, polygon, id of the incident."""
    out = []
    for key in ("geo_old", "geo_2020", "geo_new"):
        for f in layer(key):
            a, g = f["attributes"], shape((f.get("geometry") or {}).get("rings"))
            if g is None or "rescribed" in (a.get("FEATURE_CA") or a.get("poly_FeatureCategory") or ""):
                continue
            if key == "geo_new":
                if a.get("attr_IncidentTypeCategory") not in ("WF", "CX", None):
                    continue
                when = a["attr_FireDiscoveryDateTime"] or a["poly_PolygonDateTime"]
                if not when:
                    continue
                out.append({"y": pd.Timestamp(when, unit="ms").year, "name": a["poly_IncidentName"] or a["attr_IncidentName"], "acres": a["poly_GISAcres"], "g": g, "irwin": a["poly_IRWINID"] or a["attr_IrwinID"], "src": 2})
            elif a["FIRE_YEAR_INT"] and a["FIRE_YEAR_INT"] >= FIRST:
                out.append({"y": int(a["FIRE_YEAR_INT"]), "name": a["INCIDENT"], "acres": a["GIS_ACRES"], "g": g, "irwin": a["IRWINID"], "src": 1})
    for q in out:
        q["irwin"] = (q["irwin"] or "").strip("{} ").upper()
        q["p"] = plain(q["name"])
    return out


def merged(list_):
    """Outlines of the same year that mostly cover each other, or carry the same incident number, are one fire."""
    fires = []
    for y, some in pd.Series(list_).groupby([q["y"] for q in list_]):
        some = sorted(some, key=lambda q: (-q["acres"], q["src"]))
        kept, number = [], {}
        tree = shapely.STRtree([q["g"] for q in some])
        order = {id(q): k for k, q in enumerate(some)}
        gone = set()
        for k, q in enumerate(some):
            if k in gone:
                continue
            q["also"] = set()
            for j in tree.query(q["g"], predicate="intersects"):
                r = some[j]
                if j <= k or j in gone or r["g"].area == 0:
                    continue
                if q["g"].intersection(r["g"]).area > 0.55 * r["g"].area:
                    gone.add(j)
                    q["also"] |= {r["p"]}
                    q["irwin"] = q["irwin"] or r["irwin"]
                    if nameless(q["p"]) and not nameless(r["p"]):
                        q["name"], q["p"] = r["name"], r["p"]
            if q["irwin"] and q["irwin"] in number:
                number[q["irwin"]]["g"] = number[q["irwin"]]["g"].union(q["g"])
                continue
            if q["irwin"]:
                number[q["irwin"]] = q
            kept.append(q)
        # Pieces of one fire under one name, close together.
        by = defaultdict(list)
        for q in kept:
            by[q["p"]].append(q)
        for p, same in by.items():
            while same:
                q = same.pop(0)
                if not nameless(p):
                    for r in list(same):
                        if q["g"].distance(r["g"]) < 0.06 and not (q["irwin"] and r["irwin"]):
                            q["g"], q["acres"] = q["g"].union(r["g"]), q["acres"] + (r["acres"] if q["g"].intersection(r["g"]).area < 0.3 * r["g"].area else 0)
                            same.remove(r)
                fires.append(q)
    return fires


def like(a, b):
    """The same name, or one the beginning of the other."""
    return a == b or (min(len(a), len(b)) >= 5 and (a.startswith(b + " ") or b.startswith(a + " ") or a.replace(" ", "") == b.replace(" ", "")))


def main():
    fires = merged(outlines())
    for q in fires:
        c = q["g"].representative_point()
        q["x"], q["yy"] = c.x, c.y
    print(len(fires), "fires with an outline", flush=True)

    # Incidents since 2014.
    ms = lambda v: pd.Timestamp(v, unit="ms") if v else None
    inc = []
    for f in layer("incidents_xy"):
        a, g = f["attributes"], f.get("geometry") or {}
        if a["FireDiscoveryDateTime"] and g.get("x") and a["IncidentSize"] < 3e6:
            inc.append({"irwin": (a["IrwinID"] or "").strip("{} ").upper(), "p": plain(bare(a["IncidentName"])), "name": bare(a["IncidentName"]), "t": ms(a["FireDiscoveryDateTime"]), "end": ms(a["ContainmentDateTime"] or a["FireOutDateTime"]), "acres": TYPED.get((a["IrwinID"] or "").strip("{} ").upper()) or a["FinalAcres"] or a["IncidentSize"], "x": g["x"], "yy": g["y"],
                        "cpx": plain(a["CpxName"]), "cpxname": a["CpxName"], "cost": a["EstimatedFinalCost"] or a["EstimatedCostToDate"] or 0, "cause": a["FireCause"], "child": a["IsCpxChild"], "state": (a["POOState"] or "")[3:], "county": a["POOCounty"]})
    number = {q["irwin"]: q for q in fires if q["irwin"]}
    byyear = defaultdict(list)
    for q in fires:
        byyear[q["y"]].append(q)
    trees = {y: shapely.STRtree([q["g"] for q in v]) for y, v in byyear.items()}
    joined, extra = Counter(), []
    for a in sorted(inc, key=lambda a: -a["acres"]):
        q, y = number.get(a["irwin"]), a["t"].year
        if q is None and y in trees:
            at, how = Point(a["x"], a["yy"]), None
            for j in trees[y].query(at.buffer(0.5)):
                r = byyear[y][j]
                d = r["g"].distance(at)
                if (like(a["p"], r["p"]) or any(like(a["p"], p) for p in r["also"])) and d < 0.4 or d < 0.03 and 0.4 < a["acres"] / r["acres"] < 2.5:
                    if how is None or d < how:
                        q, how = r, d
        if q is not None:
            joined["incident with an outline"] += 1
            # The list also has whole complexes. Lying on the outline of one of their fires they may date it, but their size is not its size.
            own = a["irwin"] == q["irwin"] or like(a["p"], q["p"])
            if "t" not in q or a["irwin"] == q["irwin"] or own and not q.get("own"):
                q.update(t=a["t"], end=a["end"], cause=a["cause"], state=a["state"], county=a["county"])
                if own:
                    q["own"] = True
                    # Many outlines were drawn while the fire still grew. The number of the fire itself counts, one under a like name only if it is close.
                    if q["acres"] < a["acres"] and (a["irwin"] == q["irwin"] or a["acres"] < 1.5 * q["acres"]):
                        q["drawn"], q["acres"] = q.get("drawn", q["acres"]), a["acres"]
            q["cost"] = max(q.get("cost", 0), a["cost"])
            if a["cpx"]:
                q["also"].add(a["cpx"])
                if a["irwin"] == q["irwin"] and not like(a["cpx"], q["p"]):
                    q["part"] = a["cpxname"]
            if nameless(q["p"]):
                q["name"], q["p"] = a["name"], a["p"]
            continue
        inside = y in trees and any(byyear[y][j]["g"].buffer(0.01).contains(Point(a["x"], a["yy"])) and a["acres"] < 2.5 * byyear[y][j]["acres"] for j in trees[y].query(Point(a["x"], a["yy"])))
        # A member of a complex that nobody drew counts by itself, unless the complex is there as a whole.
        whole = a["child"] and any(q["p"] == a["cpx"] for q in [*byyear[y], *(q for q in extra if q["y"] == y)])
        twin = next((q for q in extra if q["y"] == y and q["p"] == a["p"] and not nameless(a["p"]) and np.hypot(q["x"] - a["x"], q["yy"] - a["yy"]) < 0.5), None)      # filed twice, by the state and by the county
        if twin:
            twin["t"] = min(twin["t"], a["t"])
        elif not inside and not whole:
            extra.append({"y": y, "name": a["name"], "p": a["p"], "acres": a["acres"], "g": None, "irwin": a["irwin"], "x": a["x"], "yy": a["yy"], "also": {a["cpx"]} - {""}, **{k: a[k] for k in ("t", "end", "cause", "state", "county", "cost")}})
            joined["incident without an outline"] += 1
    # A complex that nobody drew, while its fires are there: it would count them twice.
    def split(c):
        reach = 0.25 + 1.5 * np.sqrt(c["acres"] * 0.00405 / np.pi) / 111
        part = [q["acres"] for q in byyear[c["y"]] + extra if q is not c and q["acres"] and q["acres"] < 1.3 * c["acres"] and "COMPLEX" not in str(q["name"]).upper() and np.hypot((q["x"] - c["x"]) * 0.75, q["yy"] - c["yy"]) < reach and (q.get("t") is None or abs((q["t"] - c["t"]).days) < 30)]
        return "COMPLEX" in c["name"].upper() and sum(part) > 0.5 * c["acres"]
    whole = [c for c in extra if split(c)]
    extra = [c for c in extra if not any(c is w for w in whole)]
    print(len(whole), "complexes left out because their fires are there:", ", ".join(f"{c['name']} {c['y']}" for c in whole[:40]))
    fires += extra

    # First national report, for fires without a day of discovery.
    first = {}
    for f in layer("imsr"):
        a = f["attributes"]
        if a["initial_imsr_date"] and a["latitude"]:
            t = ms(a["initial_imsr_date"])
            first.setdefault((t.year, plain(a["fire_name"])), []).append((t.normalize(), a["longitude"], a["latitude"], a["size"]))
    names = defaultdict(list)
    for (y, p), v in first.items():
        names[y].append((p, v))
    for q in fires:
        if "t" in q or nameless(q["p"]):
            continue
        best = None
        for p, v in names.get(q["y"], []):
            if like(p, q["p"]) or any(like(p, o) for o in q["also"]):
                for t, x, y, size in v:
                    if np.hypot((x - q["x"]) * np.cos(np.radians(y)), y - q["yy"]) < 1.2 and (best is None or t < best):
                        best = t
        if best is not None:
            q["t"], q["reported"] = best, True
            joined["dated by the first national report"] += 1
    # Fires of those reports that nobody drew: mostly the plains, 2004 to 2013.
    for y in range(2004, 2014):
        for p, v in names.get(y, []):
            v = [r for r in v if r[3] and 1000 <= r[3] < 3e6]
            if not v or nameless(p):
                continue
            t, x, la, _ = min(v)
            size, at = max(r[3] for r in v), Point(x, la)
            known = any(like(p, o) and byyear[y][j]["g"].distance(at) < 1.2 for j in trees[y].query(at.buffer(1.3)) for o in [byyear[y][j]["p"], *byyear[y][j]["also"]]) or any(byyear[y][j]["g"].distance(at) < 0.05 and 0.5 < size / byyear[y][j]["acres"] < 2 for j in trees[y].query(at.buffer(0.06)))
            if not known:
                q = {"y": y, "name": p, "p": p, "acres": size, "g": None, "irwin": "", "x": x, "yy": la, "also": set(), "t": t, "reported": True}
                fires.append(q)
                byyear[y].append(q)
                joined["fires known only from national reports"] += 1

    # Place names.
    land = Counties()
    code = pd.read_csv(CURATED / "states.csv").set_index("st")["name"].to_dict()
    for q in fires:
        c = land.at(q["x"], q["yy"])
        q["fips"] = c
        q["state"] = land.state.get(c // 1000) or code.get(q.get("state")) or ""

    # NOAA Storm Events.
    d = rows("fire")
    d["text"] = (d["EVENT_NARRATIVE"].fillna("") + " " + d["EPISODE_NARRATIVE"].fillna(""))
    d["flat"] = " " + d["text"].str.upper().str.replace(r"[^A-Z0-9]+", " ", regex=True) + " "
    d["y"] = d["b"].dt.year
    pool = defaultdict(list)
    for q in fires:
        if not nameless(q["p"]) and q["y"] >= 1996:
            for p in {q["p"], *q["also"]}:
                if len(p) > 2:
                    pool[(q["state"], q["y"])].append((p, q))
    told = defaultdict(list)
    left = []
    fixed = {}
    for r in pd.read_csv(CURATED / "fire_links.csv").itertuples():
        y, p = r.fire.split(" ", 1)
        fixed[r.episode] = max((q for q in fires if q["y"] == int(y) and p in {q["p"], *q["also"]}), key=lambda q: q["acres"])
    size_of = lambda text: [float(v.replace(",", "")) for v in re.findall(r"\b(\d[\d,]{2,9})[ -]acre", text)]
    for r in d.itertuples():
        near = lambda q: q.get("t") is None or -20 <= (r.b - q["t"]).days <= 120
        best = None
        for p, q in pool.get((r.state, r.y), []):
            k = min((k for k in (r.flat.find(f" {p} {w}") for w in ("FIRE", "WILDFIRE", "COMPLEX", "BLAZE")) if k >= 0), default=-1)
            if k >= 0 and near(q) and (best is None or (-k, len(p), q["acres"]) > best[0]):
                best = ((-k, len(p), q["acres"]), q)
        if best is None:                                              # the name without the word fire after it: long or unusual names only
            some = [(len(p), -abs((r.b - q["t"]).days) if q.get("t") is not None else -99, id(q), q) for p, q in pool.get((r.state, r.y), []) if len(p) > 4 and p not in COMMON and near(q) and f" {p} " in r.flat]
            best = (0, max(some)[3]) if some else None
        if best is None and r.dead + r.usd > 0:                       # no name, but the same number of acres
            acres = size_of(r.text)
            some = [q for p, q in pool.get((r.state, r.y), []) if near(q) and q.get("t") is not None and any(abs(v / q["acres"] - 1) < 0.02 for v in acres)]
            best = (0, some[0]) if len({id(q) for q in some}) == 1 else None
        q = fixed.get(int(r.EPISODE_ID)) or (best and best[1])
        if q:
            told[id(q)].append(r)
        else:
            left.append(r)
    joined["storm reports joined by name"] = sum(map(len, told.values()))
    joined["storm reports without a fire"] = len(left)

    fix = {(int(r.episode), r.field): r.value for r in pd.read_csv(CURATED / "fire_fixes.csv").itertuples()}

    def account(rs):
        """Deaths, injuries and damage of one fire. Its forecast zones repeat the same numbers, so equal ones count once."""
        total = {}
        for c in ("dead", "dead2", "hurt", "usd"):
            zone = {}
            for r in rs:                                               # a fire that burns for months is written up every month: the largest number stands
                if getattr(r, c) > 0 and (r.CZ_NAME not in zone or getattr(r, c) > getattr(zone[r.CZ_NAME], c)):
                    zone[r.CZ_NAME] = r
            said = {(str(r.EVENT_NARRATIVE or r.EPISODE_NARRATIVE)[:160], getattr(r, c)) for r in zone.values()}
            values = [v for _, v in said]
            total[c] = max(values) if len(set(values)) == 1 and values[0] > 1 else sum(values)
            for r in rs:
                total[c] = fix.get((int(r.EPISODE_ID), c), total[c])
        return total

    # Fires NOAA wrote about that are not in the outlines: kept when someone died or it cost half a million dollars.
    known = pd.read_csv(CURATED / "fire_names.csv").set_index("episode")["name"].to_dict()
    episodes = defaultdict(list)
    for r in left:
        episodes[(r.EPISODE_ID, r.state)].append(r)
    stop = {"MASSIVE", "WILDLAND", "THE", "A", "RED FLAG", "THIS", "STRUCTURE", "GRASS", "BRUSH", "STATE", "COUNTY", "VOLUNTEER", "LOCAL", "FOREST", "SERVICE", "HOUSE", "NATIONAL", "ONE", "LARGE", "CAL", "ANOTHER", "TEXAS", "CITY", "RURAL"}
    lone = 0
    for (ep, state), rs in episodes.items():
        n = account(rs)
        if n["dead"] + n["dead2"] == 0 and n["usd"] < 5e5:
            continue
        found = Counter(m for r in rs for m in re.findall(r"\b((?:[A-Z][\w'-]+ ){1,3}(?:Fire|Complex))\b(?! Dep| Dis| Res| Mar| Wea| Pro| Sta| Chief| Auth)", r.text) if m.split()[0].upper() not in stop and m.split()[-2].upper() not in stop)
        zone = Counter(r.CZ_NAME.title() for r in rs).most_common(1)[0][0]
        name = found.most_common(1)[0][0].strip() if found else ""
        acres = [v for r in rs for v in size_of(r.text)]
        # The same fire under another spelling, or without its name: same state and year, and the same size within 3 percent.
        twins = {id(q): q for q in byyear[rs[0].b.year] if q["state"] == state and any(v >= 1000 and abs(v / q["acres"] - 1) < 0.03 for v in acres) or q["state"] == state and name and like(plain(name), q["p"])}
        if len(twins) == 1:
            q = next(iter(twins.values()))
            told[id(q)] += rs
            joined["storm reports joined by size or spelling"] += len(rs)
            continue
        q = {"y": rs[0].b.year, "name": re.sub(r" Fire$", "", name) or zone, "said": known.get(int(ep)) or (nice(name) if name else f"Fire in {zone}"), "p": plain(name), "acres": max(acres) if acres else None, "g": None, "irwin": "", "also": set(), "x": None, "yy": None, "state": state, "fips": int(rs[0].fips) or None, "t": min(r.b for r in rs), "end": max(r.e for r in rs), "ep": int(ep)}
        told[id(q)] = rs
        fires.append(q)
        lone += 1
    joined["fires known only from storm reports"] = lone

    # Wind of the first two days: gusts measured in the area of the same weather office.
    w = rows("wind")
    w["mph"] = pd.to_numeric(w["MAGNITUDE"], errors="coerce") * MPH
    spots = w[(w["la"].between(17, 72)) & (w["lo"] < -60)]
    spots = spots.groupby([spots["la"].round(1), spots["lo"].round(1)])["WFO"].agg(lambda v: v.mode().iloc[0]).reset_index()
    near = shapely.STRtree(shapely.points(spots["lo"], spots["la"]))
    w = w[(w["MAGNITUDE_TYPE"].str.strip() == "MG") & (w["mph"] >= 40)].sort_values("b")
    office = {o: g for o, g in w.groupby("WFO")}

    def gusts(q):
        if q.get("t") is None or q.get("reported") or q["y"] < 1996:
            return []
        rs = told.get(id(q))
        o = rs[0].WFO if rs else spots["WFO"].iloc[int(near.nearest(Point(q["x"], q["yy"])))] if q["x"] is not None else None
        g = office.get(o)
        if g is None:
            return []
        g = g[(g["b"] >= q["t"] - pd.Timedelta(hours=12)) & (g["b"] <= q["t"] + pd.Timedelta(hours=48))].sort_values("mph", ascending=False).drop_duplicates("CZ_NAME").head(6)
        return [[round(r.mph), r.CZ_NAME.title(), r.b.strftime("%Y-%m-%d %H:%M"), cut(clean(r.EVENT_NARRATIVE), 330)] for r in g.itertuples()]

    # Writing.
    def ring(g):
        """Outer rings as whole numbers of 0.001 degree: first point, then steps. Thinned in step with the size of the fire."""
        tol = min(0.004, max(0.0008, 0.012 * g.area ** 0.5))
        out = []
        for p in sorted(g.geoms if isinstance(g, MultiPolygon) else [g], key=lambda p: -p.area)[:40]:
            if out and p.area < 0.004 * g.area:
                break
            c = np.round(np.array(p.exterior.simplify(tol).coords) * 1000).astype(int)
            c = c[np.r_[True, np.any(np.diff(c, axis=0) != 0, axis=1)]]
            if len(c) > 3:
                out.append(np.vstack([c[:1], np.diff(c, axis=0)]).ravel().tolist())
        return out

    tolls = {(int(r.year), r.fire): r for r in pd.read_csv(CURATED / "fire_deaths.csv").itertuples()}
    found = set()
    events, used = [], set()
    # One small fire has 800 million dollars on file for fighting it, a slip: more than 50,000 an acre is left out.
    for q in fires:
        rs = told.get(id(q), [])
        n = account(rs) if rs else {}
        t = q.get("t")
        toll = next((tolls[(q["y"], p)] for p in [q["p"], *q["also"]] if (q["y"], p) in tolls and tolls[(q["y"], p)].state == q["state"] and (q["y"], p) not in found), None)
        if toll is not None:
            found.add((q["y"], toll.fire))
            n = {"hurt": 0, "usd": 0, "dead2": 0, **n, "dead": toll.deaths}
            q["said"] = toll.name if isinstance(toll.name, str) else q.get("said")
        if t is None and rs:
            t = min(r.b for r in rs)
        loose = 0 if t is not None else 2
        t = t if t is not None else pd.Timestamp(year=q["y"], month=1, day=1)
        acres = q["acres"]
        k = -1 if not acres else sum(acres >= s for s in SIZE)
        key = f"{t.year}-{re.sub(r'[^a-z0-9]+', '-', (q['p'] or 'unnamed').lower()).strip('-')[:34]}"
        plainkey, k2 = key, 1
        while key in used:                                         # 'Harris 2' may be the second Harris or the fire of that name
            k2 += 1
            key = f"{plainkey}-{k2}"
        used.add(key)
        number = (q.get("own") or q["g"] is None and q["irwin"]) and re.fullmatch(r"(THE )?\d{2,4}", q["p"])      # since 2014 some fires have a number for a name: the 416 fire
        said = q.get("said") or (nice(RENAME.get(q["p"], q["name"])) if number or not nameless(q["p"]) else "")
        page = {}
        if q["g"] is not None:
            page["o"] = ring(q["g"])
        if q.get("cause") and q["cause"] not in ("Undetermined", "Unknown"):
            page["cause"] = q["cause"]
        if toll is not None:
            page["toll"] = [int(toll.deaths), int(toll.structures) if toll.structures == toll.structures else 0, toll.ref]
        if q.get("part"):
            page["part"] = nice(q["part"])
        if q.get("drawn") and acres > 1.25 * q["drawn"]:
            page["drawn"] = round(q["drawn"])                     # the outline is an early one and holds only this much
        if q.get("reported"):
            page["reported"] = 1
        if rs:
            texts = []
            for r in sorted(rs, key=lambda r: (-r.dead, -r.usd, r.b)):
                for text in (r.EVENT_NARRATIVE, r.EPISODE_NARRATIVE):
                    text = clean(text) if isinstance(text, str) else ""
                    if len(text) > 40 and not any(text[:70] == o[:70] for o in texts):
                        texts.append(text)
            page["say"] = [cut(v, 1500) for v in texts[:4]]
            page["wfo"] = rs[0].WFO
            page["dead2"] = int(n["dead2"])
        wind = gusts(q) if (k >= 1 or n.get("dead") or n.get("usd")) else []
        if wind:
            page["wind"] = wind
        end = q.get("end")
        events.append({"id": key, "t": t, "loose": loose, "end": end if end is not None and t < end < t + pd.Timedelta(days=300) and not loose else None, "a": q["yy"], "o": q["x"], "k": k, "v": acres, "s": [q["state"] or "Unknown"],
                       "dead": n.get("dead", 0), "hurt": n.get("hurt", 0), "usd": n.get("usd", 0), "cause": {"Natural": "n", "Human": "h"}.get(q.get("cause"), "-"), "cost": q["cost"] if 1000 <= (q.get("cost") or 0) < max(5e7, 5e4 * (acres or 0)) else 0, "name": said, "page": {k: v for k, v in page.items() if v}})
    events = [e for e in events if e["t"].year >= FIRST]
    events.sort(key=lambda e: (e["t"], str(e["id"])))
    from record import sparse
    save("wildfires", events, "National Interagency Fire Center, NOAA Storm Events", max(e["t"] for e in events), cost=sparse([e["cost"] for e in events]), cause="".join(e["cause"] for e in events))
    missing = set(tolls) - found
    if missing:
        raise SystemExit(f"curated/fire_deaths.csv: no such fire {missing}")
    print(dict(joined))
    show = lambda e: (e["id"], e["name"], round(e["v"] or 0), e["s"][0], int(e["dead"]), f"{e['usd'] / 1e6:.0f} M")
    print("deadliest", [show(e) for e in sorted(events, key=lambda e: -e["dead"])[:14]])
    print("largest", [show(e) for e in sorted(events, key=lambda e: -(e["v"] or 0))[:12]])
    print("costliest", [show(e) for e in sorted(events, key=lambda e: -e["usd"])[:14]])
    print("dated", sum(not e["loose"] for e in events), "of", len(events), "| by decade", Counter(e["t"].year // 10 * 10 for e in events))


if __name__ == "__main__":
    main()
