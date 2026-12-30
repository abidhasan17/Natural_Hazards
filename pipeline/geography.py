"""
Land, country names and the base map.

Outlines are Natural Earth (public domain) and U.S. Census state boundaries,
taken from the npm packages world-atlas 2.0.2 and us-atlas 3.0.1.

    python pipeline/geography.py     # rebuilds data/map-world.json, data/map-detail.bin
"""
import io
import json
import struct
import tarfile

import numpy as np
import requests
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.ops import unary_union

from common import DATA, RAW, write_json

PACKAGES = {
    "world-atlas": "https://registry.npmjs.org/world-atlas/-/world-atlas-2.0.2.tgz",
    "us-atlas": "https://registry.npmjs.org/us-atlas/-/us-atlas-3.0.1.tgz",
}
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
            if s is not None and s[:, 1].max() > -62:
                land.append(steps(s, unit).ravel().tolist())
    lines = [simplify(a, 0.03) for a in interior_borders(atlas("world-atlas", "countries-50m"), "countries")]
    borders = [steps(a, unit).ravel().tolist() for a in lines if a is not None]
    write_json(DATA / "map-world.json", {"unit": unit, "land": land, "borders": borders})
    print("map-world.json", len(land), "rings,", sum(len(r) // 2 for r in land), "points")


def detail_map():
    """
    Finer coast for storm pages, 1:10m, between 55 S and 62 N. Little-endian:
        uint32 rings, uint32 border lines, then for each line
        uint32 count, int32 x0, int32 y0, (count - 1) pairs of int16 steps, 0.002 deg units
    Steps too long for int16 are split.
    """
    unit = 0.002
    rings = []
    for _, group in polygons(atlas("world-atlas", "land-10m"), "land"):
        for r in group:
            if r[:, 1].max() < -55 or r[:, 1].min() > 62:
                continue
            s = simplify(r, 0.006)
            if s is not None:
                rings.append(s)
    lines = [LineString(a).simplify(0.006).coords[:] for a in
             interior_borders(atlas("world-atlas", "countries-10m"), "countries")
             + interior_borders(atlas("us-atlas", "states-10m"), "states")]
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


if __name__ == "__main__":
    DATA.mkdir(exist_ok=True)
    hero_map()
    world_map()
    detail_map()
