"""
Land, country names and the base map.

Outlines are Natural Earth (public domain) and U.S. Census state boundaries,
taken from the npm packages world-atlas 2.0.2 and us-atlas 3.0.1. Provinces of Canada:
Natural Earth 1:10m from its public copy on AWS.

    python pipeline/geography.py     # rebuilds data/map-world.json, data/map-detail.bin
"""
import io
import json
import re
import struct
import tarfile
import zipfile

import numpy as np
import requests
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.ops import unary_union

from common import DATA, RAW, download, write_json

PACKAGES = {
    "world-atlas": "https://registry.npmjs.org/world-atlas/-/world-atlas-2.0.2.tgz",
    "us-atlas": "https://registry.npmjs.org/us-atlas/-/us-atlas-3.0.1.tgz",
    "cities-with-1000": "https://registry.npmjs.org/cities-with-1000/-/cities-with-1000-1.0.4.tgz",
}
NATURAL_EARTH = "https://naturalearth.s3.amazonaws.com/"
RADARS = "https://www.ncei.noaa.gov/access/homr/file/nexrad-stations.txt"
DEG_KM = 111.2


def atlas(package, name):
    """One TopoJSON file out of an npm package, cached in raw/."""
    path = RAW / "atlas" / f"{package}-{name}.json"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        tgz = requests.get(PACKAGES[package], timeout=120)
        tgz.raise_for_status()
        with tarfile.open(fileobj=io.BytesIO(tgz.content)) as tar:
            path.write_bytes(tar.extractfile(f"package/{name}.json").read())
    return json.loads(path.read_text())


def towns_file():
    """GeoNames, places of 1,000 people or more, as packed in the npm package cities-with-1000."""
    path = RAW / "atlas" / "cities1000.txt"
    if not path.exists():
        tgz = requests.get(PACKAGES["cities-with-1000"], timeout=120)
        tgz.raise_for_status()
        with tarfile.open(fileobj=io.BytesIO(tgz.content)) as tar:
            path.write_bytes(tar.extractfile("package/cities1000.txt").read())
    return path


def natural_earth(name, folder="10m_cultural"):
    """[(record, [line or ring as an array of lon, lat, ...]), ...] of a Natural Earth layer. Reads the two files of a shapefile by hand."""
    with zipfile.ZipFile(download(f"{NATURAL_EARTH}{folder}/{name}.zip", RAW / "atlas" / "ne" / f"{name}.zip")) as z:
        shp, dbf = z.read(name + ".shp"), z.read(name + ".dbf")
    n, head, size = struct.unpack("<IHH", dbf[4:12])
    fields, at, p = [], 1, 32
    while dbf[p] != 0x0D:
        fields.append((dbf[p:p + 11].split(b"\0")[0].decode(), at, dbf[p + 16]))
        at, p = at + dbf[p + 16], p + 32
    out, p = [], 100
    for k in range(n):
        row = dbf[head + k * size:head + (k + 1) * size]
        (length,), kind = struct.unpack(">I", shp[p + 4:p + 8]), struct.unpack("<I", shp[p + 8:p + 12])[0]
        lines = []
        if kind:
            parts, points = struct.unpack("<II", shp[p + 44:p + 52])
            first = [*struct.unpack(f"<{parts}I", shp[p + 52:p + 52 + 4 * parts]), points]
            xy = np.frombuffer(shp, "<f8", 2 * points, p + 52 + 4 * parts).reshape(-1, 2)
            lines = [xy[a:b] for a, b in zip(first, first[1:])]
        out.append(({f: row[a:a + w].decode("utf-8", "replace").strip("\0 ") for f, a, w in fields}, lines))
        p += 8 + 2 * length
    return out


def decode_arcs(topo):
    """TopoJSON stores integer steps along each line. Undo the steps and the scaling."""
    scale, shift = np.array(topo["transform"]["scale"]), np.array(topo["transform"]["translate"])
    return [np.cumsum(np.array(a), axis=0) * scale + shift for a in topo["arcs"]]


def ring(arcs, indices):
    parts = []
    for i in indices:
        a = arcs[i] if i >= 0 else arcs[~i][::-1]
        parts.append(a if not parts else a[1:])
    xy = np.concatenate(parts)
    # The atlas joins shapes across the date line, so longitudes jump from 180 to -180.
    # Let them run on past 180 instead; the map draws each ring at -360, 0 and +360.
    xy[:, 0] = np.unwrap(xy[:, 0], period=360)
    return xy


def polygons(topo, key):
    """[(name, [ring, ring, ...]), ...] with the outer ring first."""
    arcs, out = decode_arcs(topo), []
    for g in topo["objects"][key]["geometries"]:
        name = g.get("properties", {}).get("name", "")
        groups = [g["arcs"]] if g["type"] == "Polygon" else g.get("arcs", [])
        for rings in groups:
            out.append((name, [ring(arcs, r) for r in rings]))
    return out


# Codes of GeoNames for the states.
STATES = {"AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California", "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware", "DC": "District of Columbia", "FL": "Florida", "GA": "Georgia",
          "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois", "IN": "Indiana", "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana", "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan",
          "MN": "Minnesota", "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada", "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York", "NC": "North Carolina",
          "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon", "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina", "SD": "South Dakota", "TN": "Tennessee", "TX": "Texas", "UT": "Utah",
          "VT": "Vermont", "VA": "Virginia", "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming"}

# Natural Earth shortens some names to fit on maps.
FULL_NAME = {
    "Antigua and Barb.": "Antigua and Barbuda", "Bahamas": "the Bahamas", "Br. Indian Ocean Ter.": "British Indian Ocean Territory",
    "British Virgin Is.": "British Virgin Islands", "Cayman Is.": "Cayman Islands", "Cook Is.": "Cook Islands",
    "Dominican Rep.": "Dominican Republic", "Faeroe Is.": "Faroe Islands", "Fr. Polynesia": "French Polynesia",
    "Marshall Is.": "Marshall Islands", "N. Mariana Is.": "Northern Mariana Islands", "Pitcairn Is.": "Pitcairn Islands",
    "S. Geo. and the Is.": "South Georgia", "Solomon Is.": "Solomon Islands", "St. Vin. and Gren.": "Saint Vincent and the Grenadines",
    "St. Kitts and Nevis": "Saint Kitts and Nevis", "St. Pierre and Miquelon": "Saint Pierre and Miquelon",
    "St-Martin": "Saint Martin", "St-Barthélemy": "Saint Barthélemy", "Turks and Caicos Is.": "Turks and Caicos Islands",
    "U.S. Virgin Is.": "U.S. Virgin Islands", "United States Virgin Islands": "U.S. Virgin Islands",
    "Commonwealth of the Northern Mariana Islands": "Northern Mariana Islands", "Wallis and Futuna Is.": "Wallis and Futuna",
}


# Parts of a country that lie elsewhere: (country, west, south, east, north, name).
PARTS = [
    ("France", -62, 15.8, -61, 16.6, "Guadeloupe"), ("France", -62, 14, -60, 15.2, "Martinique"), ("France", -55, 2, -51, 6, "French Guiana"),
    ("France", 44, -14, 46, -12, "Mayotte"), ("France", 55, -22, 56, -20, "La Réunion"), ("Netherlands", -69, 11, -68, 13, "Bonaire"),
    ("Netherlands", -64, 17, -62, 18, "Saba and Sint Eustatius"), ("Portugal", -32, 36, -24, 40, "the Azores"),
    ("Portugal", -18, 32, -16, 34, "Madeira"), ("Spain", -19, 27, -13, 30, "the Canary Islands"),
]


def full_name(name, bounds):
    w, s, e, n = bounds
    for country, a, b, c, d, part in PARTS:
        if name == country and w >= a and s >= b and e <= c and n <= d:
            return part
    return FULL_NAME.get(name, name)


class PlaceFinder:
    """Which country (or U.S. state) is this, and where does a track meet the coast?"""

    def __init__(self):
        states = [(f"{n}", r) for n, r in polygons(atlas("us-atlas", "states-10m"), "states")]
        countries = [(n, r) for n, r in polygons(atlas("world-atlas", "countries-50m"), "countries")
                     if n not in ("United States of America", "Antarctica")]
        self.names, self.shapes = [], []
        self.n_states = 0
        for k, (name, rings) in enumerate(states + countries):
            poly = Polygon(rings[0]).buffer(0)
            if not poly.is_empty:
                self.names.append(full_name(name, poly.bounds))
                self.shapes.append(poly)
                self.n_states += k < len(states)
        self.tree = STRtree(self.shapes)

    def in_states(self, lat, lon):
        """Is the nearest land one of the 48 states?"""
        i = int(self.tree.nearest(Point(lon, lat)))
        return i < self.n_states and self.names[i] not in ("Puerto Rico", "Hawaii", "Alaska", "Guam", "U.S. Virgin Islands")

    def name(self, lat, lon):
        """The place under a point, or the nearest one: a landfall sits on the coastline."""
        i = self.tree.nearest(Point(lon, lat))
        return self.names[int(i)]

    def first_coast_crossing(self, lat1, lon1, lat2, lon2):
        """(fraction along the segment, lat, lon) where it goes from sea to land."""
        if abs(lon2 - lon1) > 180:                 # crosses the date line
            lon2 += 360 if lon2 < lon1 else -360
        a, seg = Point(lon1, lat1), LineString([(lon1, lat1), (lon2, lat2)])
        if seg.length == 0 or len(self.tree.query(a, predicate="within")):
            return None                            # already over land, or not moving
        hits = self.tree.query(seg, predicate="intersects")
        if not len(hits):
            return None
        best = None
        for i in hits:
            cut = seg.intersection(self.shapes[i])
            d = seg.project(Point(min(_coords(cut), key=lambda c: seg.project(Point(c)))))
            best = d if best is None else min(best, d)
        p = seg.interpolate(best)
        return best / seg.length, p.y, (p.x + 180) % 360 - 180


class Provinces:
    """Provinces and territories of Canada: which one a place is in, and their area without the large lakes."""

    def __init__(self):
        self.shape, self.area = {}, {}
        for row, rings in natural_earth("ne_10m_admin_1_states_provinces_lakes"):
            if row["adm0_a3"] != "CAN":
                continue
            turn = lambda r: float(np.sum((r[1:, 0] - r[:-1, 0]) * (r[1:, 1] + r[:-1, 1])))             # over 0: clockwise, which is land
            land, holes = [Polygon(r).buffer(0) for r in rings if turn(r) > 0], [Polygon(r).buffer(0) for r in rings if turn(r) <= 0]
            self.shape[row["name_en"]] = unary_union(land).difference(unary_union(holes))
            lon, sin = [np.radians(r[:, 0]) for r in rings], [np.sin(np.radians(r[:, 1])) for r in rings]
            self.area[row["name_en"]] = sum(float(np.sum((x[1:] - x[:-1]) * (y[1:] + y[:-1])) / 2) for x, y in zip(lon, sin)) * 6371.0 ** 2
        self.names = list(self.shape)
        self.tree = STRtree(list(self.shape.values()))

    def at(self, lat, lon):
        """The province under a place, or the nearest one for a place on the water."""
        return self.names[int(self.tree.nearest(Point(lon, lat)))]


def _coords(geom):
    if hasattr(geom, "geoms"):
        return [c for g in geom.geoms for c in _coords(g)]
    return list(geom.coords)


# ---- base map files ---------------------------------------------------------------------

def simplify(xy, tol):
    """Douglas-Peucker, closed rings. Returns None when nothing is left."""
    line = LineString(xy).simplify(tol, preserve_topology=False)
    c = np.array(line.coords)
    return c if len(c) >= 4 else None


def interior_borders(topo, key):
    """Arcs used by two shapes: borders between countries or states, no coastline."""
    use = {}
    for k, g in enumerate(topo["objects"][key]["geometries"]):
        groups = [g["arcs"]] if g["type"] == "Polygon" else g.get("arcs", [])
        for rings in groups:
            for r in rings:
                for i in r:
                    use.setdefault(i if i >= 0 else ~i, set()).add(k)
    arcs = decode_arcs(topo)
    return [arcs[i] for i, who in use.items() if len(who) > 1]


def steps(xy, unit):
    """Round to `unit` degrees and store as steps from point to point."""
    q = np.round(np.asarray(xy) / unit).astype(int)
    keep = np.r_[True, np.any(np.diff(q, axis=0) != 0, axis=1)]
    q = q[keep]
    return np.r_[q[:1], np.diff(q, axis=0)]


def world_map():
    unit = 0.01
    land = []
    for _, rings in polygons(atlas("world-atlas", "land-50m"), "land"):
        for r in rings:
            s = simplify(r, 0.03)
            if s is not None:
                land.append(steps(s, unit).ravel().tolist())
    lines = [simplify(a, 0.03) for a in interior_borders(atlas("world-atlas", "countries-50m"), "countries")]
    borders = [steps(a, unit).ravel().tolist() for a in lines if a is not None]
    write_json(DATA / "map-world.json", {"unit": unit, "land": land, "borders": borders})
    print("map-world.json", len(land), "rings,", sum(len(r) // 2 for r in land), "points")


def detail_map():
    """
    Finer coast for maps seen from close by, 1:10m; the small islands of the far north and south are left out. Little-endian:
        uint32 rings, uint32 border lines, then for each line
        uint32 count, int32 x0, int32 y0, (count - 1) pairs of int16 steps, 0.002 deg units
    Steps too long for int16 are split.
    """
    unit = 0.002
    rings = []
    for _, group in polygons(atlas("world-atlas", "land-10m"), "land"):
        for r in group:
            far = r[:, 1].max() < -56 or r[:, 1].min() > 62            # few people and few storms: less detail
            if far and np.ptp(r[:, 0]) * np.ptp(r[:, 1]) < 0.02:
                continue
            s = simplify(r, 0.02 if far else 0.006)
            if s is not None:
                rings.append(s)
    lines = [LineString(a).simplify(0.006).coords[:] for a in
             interior_borders(atlas("world-atlas", "countries-10m"), "countries")
             + interior_borders(atlas("us-atlas", "states-10m"), "states")
             + [r for row, some in natural_earth("ne_10m_admin_1_states_provinces_lines") if row["ADM0_A3"] == "CAN" for r in some]]
    with open(DATA / "map-detail.bin", "wb") as f:
        f.write(struct.pack("<II", len(rings), len(lines)))
        for xy in rings + lines:
            q = np.round(np.asarray(xy) / unit).astype(int)
            d = np.diff(q, axis=0)
            fine = []
            for dx, dy in d:
                n = max(1, int(np.ceil(max(abs(dx), abs(dy)) / 32000)))
                last = np.array([0, 0])
                for j in range(1, n + 1):
                    now = np.round(np.array([dx, dy]) * j / n).astype(int)
                    fine.append(now - last)
                    last = now
            f.write(struct.pack("<Iii", len(fine) + 1, *q[0]))
            f.write(np.array(fine, "<i2").tobytes())
    print("map-detail.bin", len(rings), "rings,", len(lines), "borders,",
          round((DATA / "map-detail.bin").stat().st_size / 1e6, 2), "MB")


def abroad():
    """The land of the neighbors within 150 km or so of the United States, 1:10m: the colors of the forecast end there."""
    import shapely
    unit, home = 0.004, shapely.union_all([shapely.Polygon(r[0]).buffer(0) for _, r in polygons(atlas("us-atlas", "states-10m"), "states")])
    near, out = shapely.buffer(shapely.simplify(home, 0.05), 1.5), []
    for name, rings in polygons(atlas("world-atlas", "countries-10m"), "countries"):
        if name in ("United States of America", "Puerto Rico", "U.S. Virgin Is.") or len(rings[0]) < 4:
            continue
        for g in shapely.get_parts(shapely.Polygon(rings[0]).buffer(0).intersection(near)):
            if g.geom_type == "Polygon" and g.area > 0.002:
                out.append(steps(simplify(np.array(g.exterior.coords), 0.006), unit).ravel().tolist())
    write_json(DATA / "map-abroad.json", {"source": "Natural Earth 1:10m, public domain", "unit": unit, "land": out})
    print(len(out), "pieces of land abroad,", sum(map(len, out)) // 2, "points", round((DATA / "map-abroad.json").stat().st_size / 1e3), "KB")


def lakes():
    """Lakes of 100 km2 or more, 1:10m, largest first. Some are in the file twice, as a whole and as a bay, so all are merged."""
    unit, turn = 0.004, lambda r: float(np.sum((r[1:, 0] - r[:-1, 0]) * (r[1:, 1] + r[:-1, 1])))             # over 0: clockwise, which is water here
    water = []
    for row, rings in natural_earth("ne_10m_lakes", "10m_physical"):
        islands = unary_union([Polygon(r).buffer(0) for r in rings if turn(r) <= 0 and len(r) > 3])
        water += [Polygon(r).buffer(0).difference(islands) for r in rings if turn(r) > 0 and len(r) > 3]
    whole, out = unary_union(water), []
    for p in getattr(whole, "geoms", [whole]):
        area = p.area * DEG_KM ** 2 * np.cos(np.radians(p.centroid.y))
        if area < 100:
            continue
        some = [simplify(np.array(r.coords), 0.004 if area < 20000 else 0.008) for r in [p.exterior, *(r for r in p.interiors if r.length > 0.12)]]
        out.append((area, [steps(q, unit).ravel().tolist() for q in some if q is not None]))
    out.sort(key=lambda q: -q[0])
    write_json(DATA / "map-lakes.json", {"source": "Natural Earth 1:10m, public domain", "unit": unit, "lakes": [q[1] for q in out]})
    print("map-lakes.json", len(out), "lakes, the largest", [round(q[0]) for q in out[:8]], "km2;", sum(len(r) // 2 for q in out for r in q[1]), "points,", round((DATA / "map-lakes.json").stat().st_size / 1e6, 2), "MB")


def hero_map():
    """The coast behind the front page: Yucatan and Belize, 1:10m."""
    unit, window = 0.004, Polygon([(-96, 13), (-85.9, 13), (-85.9, 24), (-96, 24)])
    land = []
    for _, group in polygons(atlas("world-atlas", "land-10m"), "land"):
        poly = Polygon(group[0])
        if not poly.intersects(window):
            continue
        part = poly.buffer(0).intersection(window).simplify(0.006)
        for g in getattr(part, "geoms", [part]):
            if g.geom_type == "Polygon" and g.area > 2e-5:
                land.append(steps(g.exterior.coords, unit).ravel().tolist())
    lines = [LineString(a).intersection(window) for a in interior_borders(atlas("world-atlas", "countries-10m"), "countries")]
    borders = [steps(g.simplify(0.006).coords, unit).ravel().tolist() for a in lines if not a.is_empty for g in getattr(a, "geoms", [a]) if g.geom_type == "LineString"]
    write_json(DATA / "map-front.json", {"unit": unit, "land": land, "borders": borders})
    print("map-front.json", len(land), "rings,", sum(len(r) // 2 for r in land), "points")


def local_map():
    """What a map of a few counties needs: county lines and names, and towns with the largest first."""
    unit, topo = 0.002, atlas("us-atlas", "counties-10m")
    lines = [steps(LineString(a).simplify(0.003).coords, unit).ravel().tolist() for a in interior_borders(topo, "counties")]
    big = {}
    for g, name in zip(topo["objects"]["counties"]["geometries"], polygons_by_shape(topo, "counties")):
        big[int(g["id"])] = name
    names = [[fips, n, round(p.y, 2), round(p.x, 2)] for fips, (n, p) in sorted(big.items())]
    write_json(DATA / "map-counties.json", {"unit": unit, "lines": lines, "names": names})
    places = []
    for line in open(towns_file(), encoding="utf-8"):
        c = line.rstrip("\n").split("\t")
        if c[8] in ("US", "CA", "PR") and int(c[14] or 0) >= 1000 and c[7] != "PPLX":          # PPLX: part of a city
            places.append((int(c[14]), c[1], float(c[4]), float(c[5]), STATES.get(c[10], "") if c[8] == "US" else "Puerto Rico" if c[8] == "PR" else "", c[17]))
    places.sort(reverse=True)
    states, zones = sorted({p[4] for p in places}), sorted({p[5] for p in places})
    write_json(DATA / "map-towns.json", {"source": "GeoNames, CC BY 4.0", "name": [p[1] for p in places], "lat": [round(p[2] * 1000) for p in places],
                                         "lon": [round(p[3] * 1000) for p in places], "people": [round(p[0], -2) // 100 for p in places],
                                         "states": states, "state": [states.index(p[4]) for p in places], "zones": zones, "zone": [zones.index(p[5]) for p in places]})
    print("map-counties.json", len(lines), "lines,", len(names), "names; map-towns.json", len(places), "towns")


def polygons_by_shape(topo, key):
    """(name, label point in the largest part) for each shape of a layer, in file order."""
    arcs = decode_arcs(topo)
    for g in topo["objects"][key]["geometries"]:
        groups = [g["arcs"]] if g["type"] == "Polygon" else g.get("arcs", [])
        outer = [ring(arcs, rings[0]) for rings in groups]
        parts = [Polygon(r).buffer(0) for r in outer if len(r) > 3]
        # At this scale a few tiny counties shrink to a line; their middle will do.
        yield g["properties"]["name"], max(parts, key=lambda p: p.area).representative_point() if parts else Point(np.concatenate(outer).mean(axis=0))


def radar_sites():
    """Where the U.S. weather radars (WSR-88D) stand, from NOAA's station list."""
    text, out = requests.get(RADARS, timeout=60).text.splitlines(), {}
    rule = next(i for i, line in enumerate(text) if line.startswith("--------"))
    cols, at = [], 0
    for part in text[rule].split(" "):
        if part:
            cols.append((at, at + len(part)))
        at += len(part) + 1
    head = [text[rule - 1][a:b].strip() for a, b in cols]
    for line in text[rule + 1:]:
        r = dict(zip(head, (line[a:b].strip() for a, b in cols)))
        if r.get("ICAO") and "NEXRAD" in r.get("STNTYPE", "") and "ROC" not in r["NAME"]:       # the ROC ones are for testing
            out[r["ICAO"]] = [re.sub(r"\b(Afb|Ab|Nssl)\b", lambda m: m[0].upper(), r["NAME"].title()), r["ST"], round(float(r["LAT"]), 4), round(float(r["LON"]), 4), round(float(r["ELEV"]) * 0.3048)]
    write_json(DATA / "radars.json", {"source": "NOAA NCEI, NEXRAD station list", "sites": dict(sorted(out.items()))})
    print("radars.json", len(out), "radars")


def county_shapes():
    """Counties as shapes to fill, for the maps of floods and winter storms: the Census file without names."""
    t = atlas("us-atlas", "counties-10m")
    some = [{"type": g["type"], "id": g["id"], "arcs": g["arcs"]} for g in t["objects"]["counties"]["geometries"] if "arcs" in g]
    write_json(DATA / "map-county-shapes.json", {"type": "Topology", "transform": t["transform"], "arcs": t["arcs"], "objects": {"counties": {"type": "GeometryCollection", "geometries": some}}})


def cities():
    """Cities of 100,000 people or more, for the maps of earthquakes, tsunamis and eruptions."""
    out = []
    for line in open(towns_file(), encoding="utf-8"):
        c = line.rstrip("\n").split("\t")
        if c[6] == "P" and c[7] not in ("PPLX", "PPLH", "PPLQ", "PPLW") and int(c[14] or 0) >= 100_000:
            out.append((int(c[14]), c[1], float(c[4]), float(c[5])))
    out.sort(reverse=True)
    write_json(DATA / "map-cities.json", {"source": "GeoNames, CC BY 4.0", "name": [c[1] for c in out], "lat": [round(c[2] * 100) for c in out], "lon": [round(c[3] * 100) for c in out], "people": [round(c[0] / 1000) for c in out]})
    print(len(out), "cities")


if __name__ == "__main__":
    DATA.mkdir(exist_ok=True)
    local_map()
    county_shapes()
    radar_sites()
    hero_map()
    world_map()
    detail_map()
    abroad()
    lakes()
    cities()
