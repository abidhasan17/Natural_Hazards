"""
NOAA's databases of significant earthquakes, tsunamis and eruptions, and the names of places on Earth.

The three databases are kept by NCEI and served at https://www.ngdc.noaa.gov/hazel/. Their files go to raw/
once; delete raw/hazel_*.json to fetch them again.
"""
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor

import pandas as pd
import requests
import shapely
from shapely.geometry import Point, Polygon

from common import RAW
from geography import atlas, polygons

API = "https://www.ngdc.noaa.gov/hazel/hazard-service/api/v1/"
WHAT = {"quakes": ("earthquakes", {"minYear": 1900}), "tsunamis": ("tsunamis/events", {}), "runups": ("tsunamis/runups", {"minYear": 1690}), "volcanoes": ("volcanoes", {})}


def get(path, **p):
    for wait in (1, 3, 9, 27):
        r = requests.get(API + path, params=p, timeout=60)
        if r.ok:
            return r.json()
        time.sleep(wait)
    raise SystemExit(f"{path} does not answer: {r.status_code}")


def database(key):
    """Every entry of one database as a table."""
    path = RAW / f"hazel_{key}.json"
    if not path.exists():
        name, p = WHAT[key]
        first = get(name, page=1, itemsPerPage=200, **p)
        with ThreadPoolExecutor(4) as pool:
            rest = list(pool.map(lambda k: get(name, page=k, itemsPerPage=200, **p)["items"], range(2, first["totalPages"] + 1)))
        path.write_text(json.dumps(first["items"] + [q for some in rest for q in some]))
    return pd.DataFrame(json.loads(path.read_text()))


def waves():
    """Numbers of the tsunamis the site has a page for: probable or definite ones since 1700."""
    t = database("tsunamis")
    return set(t["id"][(t["eventValidity"] >= 3) & (t["year"] >= 1700)].astype(int))


SMALL = {"of", "the", "and", "de", "del", "la", "near", "off", "da", "do", "el", "al"}
SIDES = {"N", "S", "E", "W", "NE", "NW", "SE", "SW", "NNE", "NNW", "SSE", "SSW", "ENE", "ESE", "WNW", "WSW", "C", "CENTRAL", "NORTHERN", "SOUTHERN", "EASTERN", "WESTERN", "SOUTHEASTERN", "SOUTHWESTERN", "NORTHEASTERN", "NORTHWESTERN", "SE.", "NE."}
FIX = {"Usa": "United States", "Uk": "United Kingdom", "Bosnia-Herzegovina": "Bosnia and Herzegovina", "Is": "Islands", "Is.": "Islands", "Papua New Guinea": "Papua New Guinea", "Turkiye": "Türkiye", "Turkey": "Türkiye"}


def words(s):
    """TOKYO BAY -> Tokyo Bay"""
    out = []
    for k, w in enumerate(re.sub(r"\s+", " ", s.strip()).split(" ")):
        low = w.lower()
        out.append(low if k and low in SMALL else "-".join(p if j and p in {"au", "sur", "de", "la", "les", "el", "i"} else p[:1].upper() + p[1:] for j, p in enumerate(low.split("-"))) if not low.startswith(("(", "'")) else low[:1] + low[1:2].upper() + low[2:])
    t = " ".join(out)
    return FIX.get(t, " ".join(FIX.get(w, w) if w in ("Is", "Is.") else w for w in t.split(" ")))


def place(location, most=3):
    """'CHINA:  NE:  TANGSHAN' -> 'Tangshan, China'. Only the first of several places."""
    parts = [p.strip(" ,.") for p in str(location).split(";")[0].split(":")]
    clean = []
    for p in parts:
        bits = [re.sub(r"^(?:(?:N|S|E|W|NE|NW|SE|SW|C|NNE|SSW|SSE|NNW)\.? )+(?!OF )", "", b.strip()) for b in p.split(",") if b.strip() and b.strip().upper() not in SIDES]
        if bits:
            clean.append(words(bits[0]) if len(bits) > 2 else " and ".join(words(b) for b in bits))
    clean = list(dict.fromkeys(clean))
    if len(clean) > most:
        clean = [clean[0], *clean[-(most - 1):]]
    return ", ".join(reversed(clean))


class Countries:
    """The country a point lies in or near."""
    FIX = {"United States of America": "United States", "Turkey": "Türkiye", "Dem. Rep. Congo": "DR Congo", "Solomon Is.": "Solomon Islands", "Bosnia and Herz.": "Bosnia and Herzegovina", "Dominican Rep.": "Dominican Republic", "Marshall Is.": "Marshall Islands", "N. Mariana Is.": "Northern Mariana Islands", "S. Geo. and the Is.": "South Georgia", "Cook Is.": "Cook Islands",
           "Eq. Guinea": "Equatorial Guinea", "Fr. S. Antarctic Lands": "French Southern Lands", "Central African Rep.": "Central African Republic", "S. Sudan": "South Sudan", "Fr. Polynesia": "French Polynesia", "Br. Indian Ocean Ter.": "British Indian Ocean Territory", "Macedonia": "North Macedonia", "St. Vin. and Gren.": "Saint Vincent and the Grenadines", "Heard I. and McDonald Is.": "Heard Island"}

    def __init__(self):
        self.names, shapes = [], []
        for name, rings in polygons(atlas("world-atlas", "countries-50m"), "countries"):
            for r in rings[:1] if False else rings:
                if len(r) > 3:
                    p = Polygon(r)
                    shapes.append(p if p.is_valid else p.buffer(0))
                    self.names.append(self.FIX.get(name, name))
        self.tree = shapely.STRtree(shapes)
        self.shapes = shapes

    def at(self, x, y, reach=2.0):
        """Name, or '' farther than `reach` degrees from any land."""
        best, near = "", reach
        for shift in (0, 360, -360):
            p = Point(x + shift, y)
            for j in self.tree.query(p.buffer(reach)):
                d = self.shapes[j].distance(p)
                if d < near or (d == 0 and not best):
                    best, near = self.names[j], d
        return best
