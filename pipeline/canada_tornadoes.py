"""
Tornadoes in Canada, from two open lists.

    python pipeline/canada_tornadoes.py     # after geography.py; half a minute once the downloads are in raw/canada

1980 to 2009  Canadian National Tornado Database, Environment and Climate Change Canada.
              Open Government Licence - Canada.
2017 to now   Northern Tornadoes Project (NTP), Western University. CC BY-NC 4.0: free to share and adapt with credit,
              not for commercial use. That holds for the files written here too.
2010 to 2016  No open list. The NTP has these years, but shows them only to people with an account.

Writes data/canada-tornadoes.json (one line of numbers per tornado, for charts and maps) and
data/canada-tornado/<year>.json (paths, texts and where to find survey points and aerial photos).

Left out: tornadoes that stayed over water, as in the U.S. list and in the NTP's own long-term counts.
"""
import csv
import json
import math
import re
import time
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import requests

from common import CURATED, DATA, RAW, download, write_json
from geography import Provinces

HERE = RAW / "canada"
ECCC = "https://data-donnees.az.ec.gc.ca/api/file?path=/weather/products/canadian-national-tornado-database-verified-events-1980-2009-public/CanadianNationalTornadoDatabase_1980-2009.xlsx"
NTP = "https://services.arcgis.com/rGKxabTU9mcXMw7k/arcgis/rest/services/"
HUB = "https://ntpopendata-westernu.opendata.arcgis.com/api/search/v1/collections/all/items?limit=100&startindex="
EPOCH = datetime(1950, 1, 1)
CODE = {"BC": "British Columbia", "AB": "Alberta", "SK": "Saskatchewan", "MB": "Manitoba", "ON": "Ontario", "QC": "Quebec", "NB": "New Brunswick",
        "NS": "Nova Scotia", "PE": "Prince Edward Island", "NL": "Newfoundland and Labrador", "YT": "Yukon", "NT": "Northwest Territories", "NU": "Nunavut"}
ZONE = {"BC": "Vancouver", "AB": "Edmonton", "SK": "Regina", "MB": "Winnipeg", "ON": "Toronto", "QC": "Toronto", "NB": "Moncton", "NS": "Halifax", "PE": "Halifax", "NL": "St_Johns"}
# Hours from local time to UTC that occur in each province, for the check of the old list.
HOURS = {"BC": (6, 7, 8), "AB": (6, 7), "SK": (6, 7), "MB": (5, 6), "ON": (4, 5, 6), "QC": (4, 5), "NB": (3, 4), "NS": (3, 4), "PE": (3, 4), "NL": (2.5, 3, 3.5, 4)}
OFFSET = {"PDT": -7, "MDT": -6, "CDT": -5, "EDT": -4, "ADT": -3, "NDT": -2.5, "PST": -8, "MST": -7, "CST": -6, "EST": -5, "AST": -4, "NST": -3.5}
rad = math.pi / 180


def fetch(name, where, fields="*", order="OBJECTID"):
    """All rows of a layer of the NTP, 1000 at a time. Kept in raw/canada."""
    path, rows = HERE / f"{name}.json", []
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    while True:
        r = requests.get(f"{NTP}{where}/query", timeout=90, params={"where": "1=1", "outFields": fields, "outSR": 4326, "geometryPrecision": 5, "orderByFields": order, "resultOffset": len(rows), "resultRecordCount": 1000, "f": "json"}).json()
        if "error" in r:
            raise RuntimeError(r["error"])
        rows += r["features"]
        if not r.get("exceededTransferLimit"):
            break
        time.sleep(0.5)
    path.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    print(f"downloaded {name}, {len(rows)} rows")
    return rows


def km(a, b):
    """Between two points [lat, lon]."""
    return 111.195 * math.hypot(b[0] - a[0], (b[1] - a[1]) * math.cos((a[0] + b[0]) / 2 * rad))


def ahead(p, bearing, dist):
    return [round(p[0] + dist * math.cos(bearing * rad) / 111.195, 4), round(p[1] + dist * math.sin(bearing * rad) / 111.195 / math.cos(p[0] * rad), 4)]


def minutes(t):
    return round((t - EPOCH).total_seconds() / 60)


# ---- 1980 to 2009 ---------------------------------------------------------------------------------

def named():
    """{(date, place): name}. Without a place it is the name of the day."""
    return {(r["date"], r["place"]): r["name"] for r in csv.DictReader(open(CURATED / "canada_tornado_names.csv", encoding="utf-8"))}


def two_clocks(d):
    """
    UTC of the old list's rows, and a remark where its local and UTC time do not go together (80 of 1,548). Some differ by minutes:
    the local time is what people reported, so it counts. In 42 the dates are a day or two apart, because midnight UTC was passed and one
    of the dates not turned. Which one? Tornadoes come in clusters, so the date with more others near it wins, and the UTC date when that
    does not tell: of the rows with a clear answer, two in three were for it.
    """
    rows, fine = [], []
    for k, q in d[d["HHMM_LOCAL"].notna()].iterrows():
        pr, hm = q["PROVINCE"], int(q["HHMM_LOCAL"])
        local, utc = datetime(int(q["YYYY_LOCAL"]), int(q["MM_LOCAL"]), int(q["DD_LOCAL"]), hm // 100, hm % 100), datetime.strptime(q["UTC"].strip(), "%Y%m%d %H%M")
        zone = ZoneInfo("America/" + ("Winnipeg" if pr == "ON" and q["START_LON_W"] < -90 else ZONE[pr]))
        r = {"k": k, "utc": utc, "local": local, "zone": zone, "at": (q["START_LAT_N"], q["START_LON_W"]), "ok": (utc - local).total_seconds() / 3600 in HOURS[pr]}
        rows.append(r)
        if r["ok"]:
            fine.append(r)
    out, tally = {}, Counter()
    for r in rows:
        if r["ok"]:
            out[r["k"]] = (r["utc"], r["local"], None)
            continue
        by_local = r["local"].replace(tzinfo=r["zone"]).astimezone(timezone.utc).replace(tzinfo=None)
        by_utc = r["utc"].replace(tzinfo=timezone.utc).astimezone(r["zone"]).replace(tzinfo=None)
        if abs((by_local - r["utc"]).total_seconds()) < 5 * 3600:
            out[r["k"]] = (by_local, r["local"], f"The list gives {r['local']:%H:%M} local time but {r['utc']:%H:%M} UTC, which do not go together. The local time is used here.")
            tally["times apart, local used"] += 1
            continue
        near = lambda t: sum(abs((o["utc"] - t).total_seconds()) < 9 * 3600 and km(o["at"], r["at"]) < 500 for o in fine)
        a, b = near(by_local), near(r["utc"])
        told = f"The list gives {r['local']:%H:%M} local time on {r['local'].day} {r['local']:%B} but {r['utc']:%H:%M} UTC on {r['utc'].day} {r['utc']:%B}, so one of the dates is wrong. "
        if a > b:
            out[r["k"]] = (by_local, r["local"], told + "Other tornadoes of the region fit the local date, so it is used here.")
        else:
            out[r["k"]] = (r["utc"], by_utc, told + ("Other tornadoes of the region fit the UTC date, so it is used here." if b > a else "The UTC date is used here; mostly it is the right one in such cases."))
        tally["dates apart, " + ("neighbors say local" if a > b else "neighbors say UTC" if b > a else "no neighbors, UTC used")] += 1
    print("clocks:", dict(tally))
    return out


def government():
    d = pd.read_excel(download(ECCC, HERE / "events.xlsx"), sheet_name="Database", dtype={0: str})
    d = d.rename(columns={d.columns[0]: "UTC"})
    # What the NTP has found out since, from its two posts of May 2024. A note without a place is for all tornadoes of that day.
    notes = {(r["date"], r["place"]): [r["note"], r["source"]] for r in csv.DictReader(open(CURATED / "canada_tornado_notes.csv", encoding="utf-8"))}
    names = named()
    out, said, seen, clock = [], Counter(), Counter(), two_clocks(d)
    for k, q in zip(d.index, d.to_dict("records")):
        year, place, pr = int(q["YYYY_LOCAL"]), re.sub(r"\s+", " ", q["NEAR_CMMTY"]).strip(), q["PROVINCE"]
        seen[year] += 1
        e = {"id": -(year * 10 ** 6 + seen[year]), "name": place, "pr": CODE[pr], "r": int(q["FUJITA"]), "plain": False}
        num = lambda c: None if q[c] != q[c] else float(q[c])
        # --- when: to the minute (sharp = 1), or only the day ---
        text = q["UTC"].strip()
        if k in clock:
            utc, local, remark = clock[k]
            e["t"], e["sharp"], e["local"] = minutes(utc), 1, f"{local:%Y-%m-%d %H:%M}"
            if remark:
                e["fix"] = [remark]
        else:
            # Without a time the list gives the date in one of its columns only: local or UTC. The latter is the local date too, as it seems:
            # tornadoes nearby with a time are on that day three times as often as on the day before.
            day = datetime(year, int(q["MM_LOCAL"]), int(q["DD_LOCAL"])) if num("DD_LOCAL") is not None else datetime.strptime(text, "%Y%m%d")
            e["t"], e["sharp"], e["local"] = minutes(day + timedelta(hours=18)), 0, f"{day:%Y-%m-%d}"
        # --- where and how large ---
        start, length = [round(q["START_LAT_N"], 5), round(q["START_LON_W"], 5)], num("LENGTH_M")
        e["path"] = [start] if num("END_LAT_N") is None else [start, [round(q["END_LAT_N"], 5), round(q["END_LON_W"], 5)]]
        if len(e["path"]) == 2 and length and 9 < km(*e["path"]) * 1000 / length < 11:
            e.setdefault("fix", []).append(f"The list has a length of {length / 1000:g} km, but its two ends lie {km(*e['path']):.1f} km apart. A zero seems to be missing, so {length / 100:g} km is used here.")
            length *= 10
        e |= {"l": length, "w": num("WIDTH_MAX_M"), "from": num("MOTION_DEG"), "dead": int(num("HUMAN_FATAL") or 0), "hurt": int(num("HUMAN_INJ") or 0), "cad": num("DMG_THOUS"), "kmh": None, "region": re.sub(r"\s+", " ", q["FORECAST_REGION"]).strip()}
        day = e["local"][:10]
        e["name"] = names.get((day, place), place)
        for key in ((day, place), (day, "")):
            if key in notes:
                e["note"] = notes[key]
                said[key] += 1
        out.append(e)
    assert set(said) == set(notes) and all(n == 1 for k, n in said.items() if k[1]), (set(notes) - set(said), said)
    print(len(out), "from the government list;", sum(e["sharp"] for e in out), "with a time;", sum("note" in e for e in out), "with a later finding")
    return out


# ---- 2017 to now ------------------------------------------------------------------------------------

def tidy(text):
    return re.sub(r"[ \t\xa0]+", " ", re.sub(r"\s*\n\s*", "\n", (text or "").replace("\r", ""))).strip()


# What first led the project to a place: only its own search in satellite pictures and along storm tracks, no report from anyone.
OWN = {"systematic_satellite_review", "ai_assisted_satellite_review", "storm_track_of_interest_eg_base"}
FINDS = {"satellite": "satellite pictures", "ground": "a ground survey", "drone": "drones", "aerial": "photos from an aircraft"}


def project():
    raw = [f["attributes"] | {"at": f.get("geometry")} for f in fetch("ntp-events", "NTP_Event_Summaries_stakeholder/FeatureServer/0", order="objectid")]
    lines = defaultdict(list)
    for f in fetch("ntp-lines", "Damage_Locations_(Open_Data)/FeatureServer/3"):
        lines[f["attributes"]["JoinID"]].append([[round(y, 5), round(x, 5)] for part in f["geometry"]["paths"] for x, y in part])
    out, all_events, double, water, known = [], [], 0, 0, {}
    for q in raw:
        if not q["event_type"] or not q["at"]:
            continue
        start = [round(q["at"]["y"], 5), round(q["at"]["x"], 5)]
        path, how = [start], 0
        some = lines.get(q["JoinID"], [])
        if some:
            # The whole track and its parts by province are filed under one number, and once two tornadoes are: take the line that fits length and start.
            size = lambda p: sum(km(a, b) for a, b in zip(p, p[1:]))
            path, how = min(some, key=lambda p: (abs(size(p) - (q["track_length"] or size(p))) > 0.6, km(p[0], start))), 1
        elif q["track_length"] and q["mean_motion_from"] is not None:
            path, how = [start, ahead(start, q["mean_motion_from"] + 180, q["track_length"])], 2
        when = datetime(q["Year"], q["month"], q["day"])
        all_events.append({"q": q, "day": when, "path": path, "words": words(q["event_name"])})
        if q["event_type"] == "tornado_over_water":
            water += 1
        if q["event_type"] != "tornado_over_land":
            continue
        local = when + timedelta(hours=q["time"] // 100, minutes=q["time"] % 100)
        utc = local - timedelta(hours=OFFSET[q["timezone"]])
        assert utc.hour * 100 + utc.minute == q["timeUTC"], q["event_name"]
        same = (tidy(q["event_name"]), local)
        if same in known and km(known[same], start) < 0.1:
            double += 1                                                                      # filed twice, word for word
            all_events.pop()
            continue
        known[same] = start
        name = re.sub(r",? \b(ON|QC|MB|SK|AB|NB|NS|BC|PE|NL)\b", "", tidy(q["event_name"]))
        # The one damage figure in the table (Barrie 2021) is the insured loss of all storms of that day, as its text says. It is in curated/canada_tornado_losses.csv.
        number = lambda k: int(q[k]) if (q[k] or "").strip().isdigit() else None
        link = re.search(r"https?://[^\s\"'<>]+", q["web_map_link"] or "")
        dod = re.fullmatch(r"\s*([A-Z0-9-]+)/DOD-(\d+) \((LB|EXP|UB)([+-]?)\)\s*", q["EFDOD"] or "")
        e = {"id": q["objectid"], "name": name, "pr": q["province"], "r": int(q["damage"][-1]), "plain": q["damage"] == "default_ef0", "t": minutes(utc), "sharp": 1, "local": f"{local:%Y-%m-%d %H:%M}", "tz": q["timezone"],
             "path": path, "line": how, "l": q["track_length"] * 1000 if q["track_length"] else None, "w": q["max_path_width"], "from": q["mean_motion_from"], "kmh": q["max_wind_speed"], "dead": number("fatalities_text") or 0, "hurt": number("injuries") or 0,
             "cad": None, "text": tidy(q["event_description"]), "what": tidy(q["damage_summary"]), "storm": {"N/A": None}.get(q["parent_storm_type"], q["parent_storm_type"]), "map": link and link.group(0),
             "quiet": bool(q["initial_data_sources"]) and set(q["initial_data_sources"].split(",")) <= OWN,
             "how": [FINDS[k] for k in FINDS if k in (q["surveys_completed"] or "")], "of": None if q["location_description"] in ("Start of damage track", "Start of tornado track", "Start of tornado") or how == 1 else tidy(q["location_description"])}
        if dod:
            e["di"] = [dod[1], int(dod[2]), dod[3] + dod[4]]
        differs(e)
        out.append(e)
    changed = max(q["EditDate"] for q in raw)
    print(len(out), "from the NTP;", water, "over water and", double, "filed twice left out;", Counter(e["line"] for e in out), "with a surveyed line (1), an end worked out from length and direction (2), a point (0)")
    return out, all_events, datetime.fromtimestamp(changed / 1000, timezone.utc).date().isoformat()


def differs(e):
    """The text repeats the numbers of the table. Where the two differ, say so on the page."""
    said, x = [], e["text"]
    a, b, c = (re.search(p, x) for p in (r"track length (?:of|was) (?:approx\.? |at least |about )?(\d+(?:[.,]\d+)?) ?(km|m)\b", r"wind speed of (?:at least )?(\d+) km/h", r"path width (?:of|was) (?:at least |approx\.? |about )?([\d,]+) ?m\b"))
    if a and e["l"]:
        v = float(a[1].replace(",", ".")) * (1000 if a[2] == "km" else 1)
        if abs(v - e["l"]) > 0.06 * e["l"] + 60:
            said.append(f"a length of {v / 1000:g} km where the table has {e['l'] / 1000:g} km")
    if b and e["kmh"] and int(b[1]) != e["kmh"]:
        said.append(f"a wind of {b[1]} km/h where the table has {e['kmh']} km/h")
    if c and e["w"] and int(c[1].replace(",", "")) != e["w"]:
        said.append(f"a width of {c[1]} m where the table has {e['w']} m")
    if said:
        e["fix"] = ["The project's text gives " + " and ".join(said) + ". The table is used here."]


# ---- survey points and aerial photos -------------------------------------------------------------------

SMALL = set("lac lake saint sainte north south east west les des provincial park ontario quebec tornado downburst near the and river fort point mont".split())


def words(name):
    s = unicodedata.normalize("NFD", (name or "").lower()).encode("ascii", "ignore").decode()
    return {w for w in re.findall(r"[a-z]{3,}", s) if w not in SMALL}


def off_path(lat, lon, path):
    c = 111.195 * math.cos(lat * rad)
    q = [((o - lon) * c, (a - lat) * 111.195) for a, o in path]
    best = math.hypot(*q[0])
    for a, b in zip(q, q[1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        n = dx * dx + dy * dy
        f = max(0, min(1, -(a[0] * dx + a[1] * dy) / n)) if n else 0
        best = min(best, math.hypot(a[0] + f * dx, a[1] + f * dy))
    return best


def survey_points(events, made):
    """
    Which damage points belong to which tornado. Only their numbers are kept; the pages read the points from the
    NTP's server. The tornado named in the layer is often wrong (points of 2023 under a tornado of 2026 with the same
    name), so a point goes to the nearest track of an event of the 200 days before it, among all kinds of events.
    From 0.5 km on, an event with the name the surveyor typed comes first.
    """
    mine, out, n = {e["id"]: e for e in made}, defaultdict(list), Counter()
    for f in fetch("ntp-points", "Tornado_Damage_Survey_For_Event_Maps/FeatureServer/0", "objectid,ObservationDate,Event", "objectid"):
        a, g = f["attributes"], f.get("geometry")
        if not g or not isinstance(g.get("x"), float) or not a["ObservationDate"] or re.search(r"(?i)\btest|hypothetical|training", a["Event"] or ""):
            n["trials, or without date or place"] += 1
            continue
        day, typed = datetime.fromtimestamp(a["ObservationDate"] / 1000, timezone.utc).replace(tzinfo=None), words(a["Event"])
        near = sorted(((off_path(g["y"], g["x"], e["path"]), i, bool(typed & e["words"])) for i, e in enumerate(events) if timedelta(-1) < day - e["day"] < timedelta(200) and abs(e["path"][0][0] - g["y"]) < 0.7 and abs(e["path"][0][1] - g["x"]) < 1.2))
        if near and near[0][0] >= 0.5:
            near = [q for q in near if q[2] and q[0] < 5] or [q for q in near if q[0] < 2.5]
        if not near:
            n["near nothing"] += 1
            continue
        q = events[near[0][1]]["q"]
        if q["objectid"] in mine:
            out[q["objectid"]].append(a["objectid"])
            n["on tornadoes"] += 1
        else:
            n["on downbursts and other events"] += 1
    for i, ids in out.items():
        runs = []
        for k in sorted(ids):
            if runs and k == runs[-1][1] + 1:
                runs[-1][1] = k
            else:
                runs.append([k, k])
        mine[i]["pts"], mine[i]["points"] = runs, len(ids)
    print("damage points:", dict(n), "; tornadoes with points:", len(out))


def from_utm(e, n, zone):
    """Latitude and longitude from UTM, GRS80, good to a few cm (Snyder 1987, equations 8-17 to 8-25)."""
    a, f, k0 = 6378137.0, 1 / 298.257222101, 0.9996
    e2 = f * (2 - f)
    ep, e1 = e2 / (1 - e2), (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    m = n / k0 / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256))
    p = m + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * math.sin(2 * m) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * math.sin(4 * m) + 151 * e1 ** 3 / 96 * math.sin(6 * m)
    c, t = ep * math.cos(p) ** 2, math.tan(p) ** 2
    v, r = a / math.sqrt(1 - e2 * math.sin(p) ** 2), a * (1 - e2) / (1 - e2 * math.sin(p) ** 2) ** 1.5
    d = (e - 500000) / (v * k0)
    lat = p - v * math.tan(p) / r * (d ** 2 / 2 - (5 + 3 * t + 10 * c - 4 * c ** 2 - 9 * ep) * d ** 4 / 24)
    lon = (d - (1 + 2 * t + c) * d ** 3 / 6 + (5 - 2 * c + 28 * t - 3 * c ** 2 + 8 * ep + 24 * t ** 2) * d ** 5 / 120) / math.cos(p)
    return math.degrees(lat), zone * 6 - 183 + math.degrees(lon)


def from_mercator(x, y):
    """Latitude and longitude from Web Mercator."""
    return math.degrees(2 * math.atan(math.exp(y / 6378137)) - math.pi / 2), math.degrees(x / 6378137)


# UTM zone of the map codes in use: NAD83, NAD83(CSRS) and its 2002 and version 7 realizations.
UTM = {**{26900 + z: z for z in range(7, 24)}, **{22700 + z: z for z in range(7, 25)}, 2955: 11, 2956: 12, 2957: 13, 2958: 17, 2959: 18, 2960: 19, 2961: 20, 2962: 21, 3154: 7, 3155: 8, 3156: 9, 3157: 10, 3158: 14, 3159: 15, 3160: 16, 3761: 22}


def aerial_photos(events, made):
    """Mosaics of photos from aircraft and drones, matched by date, name and place with all kinds of events. Only their addresses are kept."""
    path = HERE / "ntp-mosaics.json"
    if not path.exists():
        items, k = [], 1
        while True:
            some = requests.get(HUB + str(k), timeout=90).json()["features"]
            items += [f for f in some if "cssl.lib" in (f["properties"].get("url") or "")]
            if len(some) < 100:
                break
            k += 100
        for f in items:
            f["properties"]["url"] = f["properties"]["url"].split("?")[0]
            f["service"] = requests.get(f["properties"]["url"] + "?f=json", timeout=60).json()
            time.sleep(0.2)
        path.write_text(json.dumps([{"id": f["id"], "title": f["properties"]["title"], "url": f["properties"]["url"], "extent": f["service"]["extent"], "bands": f["service"]["bandCount"]} for f in items], ensure_ascii=False), encoding="utf-8")
    month = {m: i + 1 for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split())}
    n, lost, mine = 0, [], {e["id"]: e for e in made}
    for m in json.loads(path.read_text(encoding="utf-8")):
        d, x = re.search(r"([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}),? (\d{4})", m["title"]), m["extent"]
        code = x["spatialReference"].get("latestWkid")
        if not d or code not in UTM and code != 3857:
            lost.append((m["title"], x["spatialReference"]))
            continue
        day = datetime(int(d[3]), month[d[1].lower()], int(d[2]))
        c = [from_mercator(e, q) if code == 3857 else from_utm(e, q, UTM[code]) for e in (x["xmin"], x["xmax"]) for q in (x["ymin"], x["ymax"])]
        box = [min(p[1] for p in c), min(p[0] for p in c), max(p[1] for p in c), max(p[0] for p in c)]
        inside = lambda p: box[0] - 0.01 < p[1] < box[2] + 0.01 and box[1] - 0.01 < p[0] < box[3] + 0.01
        # How much of the track is inside the picture's frame. A night's storm may be filed under either of two dates.
        away = lambda e: abs((e["day"] - day).days)
        fit = [(sum(inside([a[0] + (b[0] - a[0]) * k / 20, a[1] + (b[1] - a[1]) * k / 20]) for a, b in zip(e["path"], e["path"][1:] or e["path"]) for k in range(21)), bool(words(m["title"].split(" - ")[0]) & e["words"]), -away(e), e["q"]["objectid"], e) for e in events if away(e) <= 1]
        # Of the events with the same name a tornado on land first; without one the event whose track fills most of the picture.
        best = max((q for q in fit if q[0] and (q[1] or not any(r[1] for r in fit))), key=lambda q: (q[1] and q[3] in mine, q[2], q[0]), default=None)
        if not best or best[3] not in mine:
            lost.append((m["title"], best and (best[4]["q"]["event_name"], best[4]["q"]["event_type"])))
            continue
        mine[best[3]].setdefault("img", []).append({"u": m["url"].split("/services/")[1].removesuffix("/ImageServer"), "k": "drone" if "Drone" in m["url"] or "Drone" in m["title"] else "aircraft", "b": [round(v, 5) for v in box], "id": m["id"]})
        n += 1
    print(n, "aerial mosaics on", sum("img" in e for e in made), "tornadoes;", len(lost), "of downbursts and other events")
    return lost


# ---- output ---------------------------------------------------------------------------------------------

def crossed(e, place):
    """Provinces a track passes through, in order. A corner of less than 300 m does not count."""
    if len(e["path"]) < 2:
        return [e["pr"]]
    run, step = Counter(), 0.1
    order = []
    for a, b in zip(e["path"], e["path"][1:]):
        n = max(1, math.ceil(km(a, b) / step))
        for k in range(n):
            f = (k + 0.5) / n
            p = place.at(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)
            run[p] += km(a, b) / n
            if p not in order:
                order.append(p)
    some = [p for p in order if run[p] >= 0.3 and p != e["pr"]]
    return [e["pr"], *some]


def write(made, through, place):
    made.sort(key=lambda e: (e["t"], e["id"]))
    names = sorted(set(CODE.values()) & {e["pr"] for e in made} | {p for e in made for p in e["in"]})
    sparse = lambda key: [v for i, e in enumerate(made) if e[key] for v in (i, e[key])]
    grid = lambda v: round(v * 1000)
    lat0, lon0 = [grid(e["path"][0][0]) for e in made], [grid(e["path"][0][1]) for e in made]
    since = [e["t"] for e in made]
    write_json(DATA / "canada-tornadoes.json", {
        "source": "1980 to 2009: Environment and Climate Change Canada, Canadian National Tornado Database, Open Government Licence - Canada. Since 2017: Northern Tornadoes Project, Western University, CC BY-NC 4.0, not for commercial use. Put together and corrected by pipeline/canada_tornadoes.py.",
        "n": len(made), "through": through, "gap": [2010, 2016], "days": {d.replace("-", ""): n for (d, p), n in named().items() if not p}, "states": names, "area": [round(place.area[p]) for p in names], "id": [e["id"] for e in made], "name": [e["name"] for e in made],
        "t": [since[0], *(b - a for a, b in zip(since, since[1:]))], "sharp": "".join(str(e["sharp"]) for e in made), "a": lat0, "o": lon0,
        "da": [grid(e["path"][-1][0]) - a for e, a in zip(made, lat0)], "do": [grid(e["path"][-1][1]) - o for e, o in zip(made, lon0)], "r": "".join(str(e["r"]) for e in made), "s": [names.index(e["pr"]) for e in made],
        "also": [[i, *(names.index(p) for p in e["in"][1:])] for i, e in enumerate(made) if len(e["in"]) > 1], "plain": [i for i, e in enumerate(made) if e["plain"]], "search": [i for i, e in enumerate(made) if e.get("quiet")],
        "l": [round(e["l"]) if e["l"] else 0 for e in made], "w": [round(e["w"]) if e["w"] else 0 for e in made], "dead": sparse("dead"), "hurt": sparse("hurt"), "cad": [v for i, e in enumerate(made) if e["cad"] for v in (i, round(e["cad"], 1))], "kmh": sparse("kmh")})
    folder = DATA / "canada-tornado"
    for f in folder.glob("*.json"):
        f.unlink()
    by = defaultdict(list)
    for e in made:
        by[(EPOCH + timedelta(minutes=e["t"])).year].append({k: e[k] for k in ("id", "path", "line", "local", "tz", "from", "text", "what", "di", "storm", "how", "of", "map", "region", "pts", "points", "img", "note", "fix") if e.get(k) not in (None, "", [], 0)})
    for year, some in by.items():
        write_json(folder / f"{year}.json", {"year": year, "licence": "Open Government Licence - Canada, Environment and Climate Change Canada" if year < 2010 else "CC BY-NC 4.0, Northern Tornadoes Project, Western University", "tornadoes": some})
    size = lambda f: f.stat().st_size / 1e6
    print(len(made), "tornadoes,", round(size(DATA / "canada-tornadoes.json"), 2), "MB; year files", round(sum(map(size, folder.glob("*.json"))), 2), "MB;", sum(len(e["in"]) > 1 for e in made), "crossed a border between provinces")


def losses(made):
    """What insurers paid: single figures from reports, in curated/canada_tornado_losses.csv."""
    refs = {r["ref"]: {k: r[k] for k in ("short", "text", "url")} for r in csv.DictReader(open(CURATED / "canada_tornado_refs.csv", encoding="utf-8"))}
    rows = []
    for r in csv.DictReader(open(CURATED / "canada_tornado_losses.csv", encoding="utf-8")):
        page = f"canada-tornadoes-{r['date'].replace('-', '')}"
        if r["place"]:
            (k,) = [e["id"] for e in made if e["local"][:10] == r["date"] and e["name"] == r["place"]]
            page = f"canada-tornado-{k}" if k > 0 else f"canada-tornado-{-k // 10 ** 6}n{-k % 10 ** 6}"
        rows.append({"page": page, "event": r["event"], "what": r["what"], "value": r["value"], "area": r["where"], "note": r["note"], "ref": r["ref"]})
    assert {r["ref"] for r in rows} == set(refs)
    write_json(DATA / "canada-tornado-losses.json", {"rows": rows, "refs": refs})
    print([r["page"] for r in rows])


def main():
    HERE.mkdir(parents=True, exist_ok=True)
    old, place = government(), Provinces()
    new, events, through = project()
    survey_points(events, new)
    aerial_photos(events, new)
    made = old + new
    for e in made:
        e["in"] = crossed(e, place)
    write(made, through, place)
    losses(made)
    return made


if __name__ == "__main__":
    main()
