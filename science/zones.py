"""
Forecast zones of the National Weather Service -> science/zone_counties.csv: which counties a zone covers, and by how much.

    python science/zones.py fetch     # outlines from api.weather.gov, one by one; can be stopped and resumed
    python science/zones.py make      # seconds

Storm Events reports ice, snow, high wind, surge, fire, drought and heat by zone, rain and storms by county. To put them side by side a
zone is laid over the counties. The zones are those of today. Zones that no longer exist are found by the name of their county where that
is possible; science/compound.py counts what is left over.
"""
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

sys.path[:0] = [str(Path(__file__).resolve().parent.parent), str(Path(__file__).resolve().parent.parent / "pipeline")]
from common import RAW                                                                     # noqa: E402

API, AGENT, KEPT = "https://api.weather.gov/zones", {"User-Agent": "natural-hazards-record research script", "Accept": "application/geo+json"}, RAW / "zones"
OUT = Path(__file__).resolve().parent / "zone_counties.csv"
AREAS = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR VI GU AS MP".split()


def get(url, **k):
    for n in range(5):
        try:
            r = requests.get(url, headers=AGENT, timeout=40, **k)
            if r.status_code in (200, 404):
                return r.json() if r.ok else None
        except requests.RequestException:
            pass
        time.sleep(1 + 2 * n)
    return None


def fetch(seconds=45):
    KEPT.mkdir(parents=True, exist_ok=True)
    end, path = time.time() + seconds, KEPT / "list.json"
    if not path.exists():
        with ThreadPoolExecutor(6) as pool:
            got = list(pool.map(lambda a: get(API, params={"type": "forecast", "area": a}), AREAS))
        path.write_text(json.dumps(sorted({f["properties"]["id"] for g in got if g for f in g["features"]})))
    ids = [i for i in json.loads(path.read_text()) if not (KEPT / f"{i}.json").exists()]

    def one(i):
        if time.time() > end:
            return 0
        d = get(f"{API}/forecast/{i}")
        if d and d.get("geometry"):
            (KEPT / f"{i}.json").write_text(json.dumps({"id": i, "name": d["properties"]["name"], "geometry": d["geometry"]}, separators=(",", ":")))
            return 1
        return 0
    with ThreadPoolExecutor(12) as pool:
        n = sum(pool.map(one, ids))
    print(len(ids), "were missing,", n, "fetched,", len(list(KEPT.glob("*Z*.json"))), "on disk")


def counties():
    """Outline of each county by FIPS code, from the package us-atlas (U.S. Census Bureau)."""
    import shapely
    from geography import atlas, decode_arcs, ring
    topo, out = atlas("us-atlas", "counties-10m"), {}
    arcs = decode_arcs(topo)
    for g in topo["objects"]["counties"]["geometries"]:
        parts = [shapely.Polygon(r) for rings in ([g["arcs"]] if g["type"] == "Polygon" else g.get("arcs", [])) if len(r := ring(arcs, rings[0])) > 3]
        if parts:
            out[int(g["id"])] = shapely.make_valid(shapely.unary_union(parts))
    return out


def make():
    """A zone covers a county if it holds a tenth of it, or if half of the zone lies in it."""
    import shapely
    c = counties()
    codes, shapes = list(c), list(c.values())
    tree, rows = shapely.STRtree(shapes), []
    for path in sorted(KEPT.glob("*Z*.json")):
        d = json.loads(path.read_text())
        z = shapely.make_valid(shapely.geometry.shape(d["geometry"]))
        for k in tree.query(z, predicate="intersects"):
            a = z.intersection(shapes[k]).area                         # in square degrees; only shares of areas at the same place are used
            of_county, of_zone = a / shapes[k].area, a / z.area if z.area else 0
            if of_county >= 0.1 or of_zone >= 0.5:
                rows.append((d["id"], codes[k], round(min(1, of_county), 2), round(min(1, of_zone), 2), d["name"]))
    OUT.write_text("zone,county_fips,share_of_county,share_of_zone,name\n" + "".join(f'{a},{b},{x},{y},"{n}"\n' for a, b, x, y, n in rows), encoding="utf-8")
    print(len({r[0] for r in rows}), "zones,", len({r[1] for r in rows}), "counties,", len(rows), "pairs")


if __name__ == "__main__":
    fetch() if sys.argv[1:] == ["fetch"] else make()
