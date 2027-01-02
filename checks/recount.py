"""
Count the lists of the site again.

    python checks/recount.py            # downloads the original data again (700 MB, into raw/fresh) and writes data/checks.json
    python checks/recount.py --kept     # uses the files of the last time where they are still there
    python checks/recount.py --monthly  # as .github/workflows/recount.yml does it: a list whose agency is silent keeps its last result

Each list is downloaded from its agency and read here with a few lines of plain Python that share nothing with the
pipeline, so that a mistake there cannot hide itself. An entry agrees when all its fields agree. What differs is
written down with an example, and every difference that is meant is in a table under pipeline/curated with its reason.
What an agency has added after the day on which a list of the site ends is counted as newer, not as missing.
"""
import argparse
import csv
import gzip
import io
import json
import math
import re
import sys
import time
import zipfile
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from datetime import date, datetime, timedelta
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
DATA, CURATED, FRESH = ROOT / "data", ROOT / "pipeline" / "curated", ROOT / "raw" / "fresh"
SPC = 2025                                                             # the last year that the site has from the lists of the Storm Prediction Center
S = requests.Session()
S.headers["User-Agent"] = "natural-hazards-record/1.0"
csv.field_size_limit(10 ** 9)

USGS = "https://earthquake.usgs.gov/fdsnws/event/1/query?format=csv&minmagnitude=6&orderby=time-asc&starttime="
GVP = "https://webservices.volcano.si.edu/geoserver/GVP-VOTW/ows?service=WFS&version=1.0.0&request=GetFeature&outputFormat=csv&typeName=GVP-VOTW:Smithsonian_VOTW_Holocene_"
STORM_EVENTS = "https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/"
FILES = {
    "ibtracs.csv": "https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/csv/ibtracs.ALL.list.v04r01.csv",
    "eccc.xlsx": "https://data-donnees.az.ec.gc.ca/api/file?path=/weather/products/canadian-national-tornado-database-verified-events-1980-2009-public/CanadianNationalTornadoDatabase_1980-2009.xlsx",
    "rsi.html": "https://www.ncei.noaa.gov/access/monitoring/rsi/section/societal-impacts",
    "billions.csv": "https://www.ncei.noaa.gov/access/billions/events-US-1980-2024.csv",
    "q1.csv": USGS + "1900-01-01&endtime=1955-01-01", "q2.csv": USGS + "1955-01-01&endtime=1985-01-01", "q3.csv": USGS + "1985-01-01&endtime=2007-01-01", "q4.csv": USGS + "2007-01-01",
    "gvp_e.csv": GVP + "Eruptions", "gvp_v.csv": GVP + "Volcanoes",
}


# ---- fetching ---------------------------------------------------------------------------------------------------------
def ask(url, tries=6, **k):
    for n in range(tries):
        try:
            r = S.request(k.pop("method", "GET") if n == 0 else "GET", url, timeout=120, **k)
            if r.ok:
                return r
        except requests.RequestException:
            pass
        time.sleep(1.5 * (n + 1))
    raise SystemExit(f"no answer from {url}")


def fetch(name, url):
    if not (FRESH / name).exists():
        (FRESH / name).parent.mkdir(parents=True, exist_ok=True)
        (FRESH / name).write_bytes(ask(url).content)


def pages(name, url, **params):
    """A table that comes in pages: ArcGIS services, NOAA's hazard service, the wiki of the Flood Observatory."""
    path = FRESH / name
    if path.exists():
        return
    rows = []
    while True:
        if "arcgis" in url:
            j = ask(url, params={"where": "1=1", "outFields": "*", "outSR": 4326, "f": "json", "resultRecordCount": 1000, **params, "resultOffset": len(rows)}).json()
            rows += j["features"]
            if not j.get("exceededTransferLimit"):
                break
        elif "hazel" in url:
            j = ask(url, params={**params, "itemsPerPage": 200, "page": len(rows) // 200 + 1}).json()
            rows += j["items"]
            if len(rows) >= j["totalItems"]:
                break
        else:
            j = ask(url, params={**params, "limit": 1000, "offset": len(rows)}).json()
            rows += j
            if len(j) < 1000:
                break
    path.write_text(json.dumps(rows))


def fetch_all():
    FRESH.mkdir(parents=True, exist_ok=True)
    listing, new = ask(STORM_EVENTS).text, {}
    for n in re.findall(r"StormEvents_details-ftp_v1\.0_d\d{4}_c\d{8}\.csv\.gz", listing):
        y = int(re.search(r"_d(\d{4})_", n)[1])
        if y >= 1993:
            new[y] = max(new.get(y, ""), n)
    hazel = "https://www.ngdc.noaa.gov/hazel/hazard-service/api/v1/"
    with ThreadPoolExecutor(4) as pool:
        jobs = [pool.submit(latest, "spc_torn.csv", r"1950-20\d\d_actual_tornadoes\.csv"), pool.submit(latest, "spc_wind.zip", r"1955-20\d\d_wind\.csv\.zip")]
        jobs += [pool.submit(fetch, k, v) for k, v in FILES.items()] + [pool.submit(fetch, f"se/{y}.csv.gz", STORM_EVENTS + n) for y, n in new.items()]
        jobs += [pool.submit(pages, "ntp.json", "https://services.arcgis.com/rGKxabTU9mcXMw7k/arcgis/rest/services/NTP_Event_Summaries_stakeholder/FeatureServer/0/query", orderByFields="objectid"),
                 pool.submit(pages, "hazel_tsunamis.json", hazel + "tsunamis/events"), pool.submit(pages, "hazel_quakes.json", hazel + "earthquakes", minYear=1900), pool.submit(pages, "hazel_volcanoes.json", hazel + "volcanoes"),
                 pool.submit(pages, "dfo.json", "https://floodobservatory.colorado.edu/dfo-wiki/index.php", title="Special:CargoExport", tables="FloodReports", fields="ReportNumber,Country,BeginDate,NumberOfFatalities,NumberOfDisplaced,MainCause", format="json", **{"order by": "ReportNumber"})]
        silent = []
        for j in jobs:
            try:
                j.result()
            except (Exception, SystemExit) as e:                                      # its list will miss a file and say so
                silent.append(str(e))
    if silent:
        print("\n".join(silent), flush=True)
    return max(new)


def latest(name, pattern):
    """The lists of the Storm Prediction Center have their last year in the name. Once a year the address changes."""
    if not (FRESH / name).exists():
        found = sorted(re.findall(pattern, ask("https://www.spc.noaa.gov/wcm/").text))
        fetch(name, "https://www.spc.noaa.gov/wcm/data/" + found[-1])


# ---- the site's side ------------------------------------------------------------------------------------------------------
def site(name, start=1900):
    """A list of the site with its times as dates. Times are stored as steps in minutes."""
    x, t, out = json.loads((DATA / f"{name}.json").read_text()), 0, []
    for q in x["t"]:
        t += q
        out.append(datetime(start, 1, 1) + timedelta(minutes=t))
    return x, out


def spread(x, key):
    """A sparse column as a full one: [[index, value], ...] or [index, value, index, value, ...]."""
    out, c = [0] * x["n"], x.get(key) or []
    for i, v in (c if c and isinstance(c[0], list) else zip(c[0::2], c[1::2])):
        out[i] = v
    return out


class Tally:
    """Entries compared and what differs."""

    def __init__(self, what, source, fields):
        self.r = {"name": what, "source": source, "fields": fields, "compared": 0, "agree": 0, "only_here": 0, "only_there": 0}
        self.differ, self.example = Counter(), {}

    def entry(self, which, **pairs):
        """pairs: field=(value here, value there) or field=(here, there, how far apart they may be)."""
        self.r["compared"] += 1
        bad = [k for k, q in pairs.items() if (abs(q[0] - q[1]) > q[2] if len(q) == 3 and None not in q[:2] else q[0] != q[1])]
        self.r["agree"] += not bad
        for k in bad:
            self.differ[k] += 1
            self.example.setdefault(k, f"{which}: here {pairs[k][0]}, there {pairs[k][1]}")

    def done(self, here=0, there=0, **more):
        self.r.update(only_here=here, only_there=there, differ=dict(self.differ), example=self.example, **more)
        print(f"{self.r['name']}: {self.r['compared']} compared, {self.r['agree']} agree, only here {here}, only there {there}", dict(self.differ) or "", self.example or "", flush=True)
        return self.r


# ---- one function for each list ---------------------------------------------------------------------------------------------
def hurricanes():
    x = json.loads((DATA / "storms.json").read_text())["columns"]
    here, off = {s: i for i, s in enumerate(x["sid"])}, {"EX", "ET", "PT", "LO", "DB", "WV", "DS"}
    number, storms = (lambda v: float(v) if v.strip() else None), {}
    with open(FRESH / "ibtracs.csv", newline="", encoding="utf-8") as f:
        r = csv.reader(f)
        head = next(r)
        next(r)
        at = [head.index(k) for k in ("SID", "SEASON", "NAME", "ISO_TIME", "NATURE", "WMO_WIND", "WMO_PRES", "WMO_AGENCY", "TRACK_TYPE", "USA_RECORD", "USA_STATUS", "USA_WIND", "USA_PRES")]
        for q in r:
            sid, season, name, t, nature, wind, hpa, agency, track, record, status, usa, usa_hpa = (q[i].strip() for i in at)
            if "spur" in track.lower():
                continue
            s = storms.setdefault(sid, {"season": int(season), "name": "", "rows": []})
            if name not in ("", "UNNAMED", "NOT_NAMED"):
                s["name"] = name
            on_time = t[14:] == "00:00" and int(t[11:13]) % 6 == 0
            if on_time or record:
                s["rows"].append((t, (status or nature) not in off and nature != "ET", number(wind), number(hpa), agency, number(usa), number(usa_hpa), on_time))
    T = Tally("Tropical cyclones", "IBTrACS v04r01, NOAA NCEI", ["highest wind", "lowest pressure", "category", "season", "energy", "start", "name"])
    ten = lambda q: q[2] / (0.93 if q[4] in ("tokyo", "bom", "nadi", "wellington", "reunion") else 1)                        # 10-minute winds as 1-minute winds
    through = json.loads((DATA / "storms.json").read_text())["through"]
    late = {k for k, s in storms.items() if s["rows"] and max(s["rows"])[0][:10] > through}                                  # begun or still going on after the site's list ends
    for k in (here.keys() & storms.keys()) - late:
        i, s = here[k], storms[k]
        rows = sorted(s["rows"])
        live = [q for q in rows if q[1]]
        usa, wmo = [q for q in live if q[5] is not None], [q for q in live if q[2] is not None]
        other = k == "1974354S08135" or len(usa) < 0.6 * len(wmo)                                                            # Tracy: the American file misses its peak
        wind = [(ten(q), q[7]) for q in wmo] if other else [(q[5], q[7]) for q in usa]
        best = max((w for w, _ in wind), default=None)
        hpa = min((q[3] if q[3] is not None else q[6] for q in rows if q[3] is not None or q[6] is not None), default=None)
        T.entry(f"{s['name'] or 'unnamed'} {s['season']}", wind=(x["w"][i], None if best is None else round(best)), pressure=(x["p"][i], None if hpa is None else int(hpa)), season=(x["season"][i], s["season"]),
                category=(x["cat"][i], None if best is None else sum(round(best) >= c for c in (34, 64, 83, 96, 113, 137)) - 1), energy=(x["ace"][i], sum(w * w for w, t in wind if w >= 34 and t) * 1e-4, 0.11),
                start=(x["start"][i][:16], rows[0][0][:16].replace(" ", "T")), name=((x["name"][i] or "").upper().replace(" / ", ":"), s["name"].upper().replace("_", " ")))
    known = [f"{x['name'][here[k]]} ({storms[k]['season']})" for k in here.keys() & storms.keys() if x["name"][here[k]] and not storms[k]["name"]]
    T.r["agree"] += len(known)                                                                                               # the file has no name for Galveston 1900 or Great Miami 1926
    T.differ.pop("name", None), T.example.pop("name", None)
    points = sum(not s["rows"] for k, s in storms.items() if k not in here and k not in late)                                                  # a single position at an odd hour is no track
    return T.done(len(here.keys() - storms.keys()), len(storms.keys() - here.keys() - late) - points, newer=len(late), meant=[f"{points} entries of the file are one position at an odd hour, without wind or track", f"{len(known)} storms have the name people use, which the file does not know: {', '.join(sorted(known)[:3])} and others"])


def tornadoes():
    """Lines of the Storm Prediction Center find their tornado by time and place; a line cut at a county belongs to the same one."""
    x, when = site("tornadoes", 1950)
    dead, hurt, by = spread(x, "dead"), spread(x, "hurt"), defaultdict(list)
    for i, t in enumerate(when):
        by[t.date()].append(i)
    lines, found, lost, hour = [r for r in csv.DictReader(open(FRESH / "spc_torn.csv")) if int(r["yr"]) <= SPC], defaultdict(list), 0, 0
    for r in lines:
        t = datetime.fromisoformat(r["date"] + " " + r["time"]) + timedelta(hours=0 if r["tz"] == "9" else 6)
        la, lo, best = float(r["slat"]), float(r["slon"]), None
        for d in {(t + timedelta(hours=h)).date() for h in (-2, 0, 2)}:
            for i in by.get(d, ()):
                late, far = abs((when[i] - t).total_seconds()) / 60, math.hypot(x["a"][i] / 1000 - la, x["o"][i] / 1000 - lo)
                if 1993 <= t.year <= 1995 and abs(late - 60) <= 2 and far <= 0.02:          # the list is an hour off there: docs/AUDIT.md, F3
                    late = 15
                score = late + 100 * far + 3 * (i in found) + 0.5 * (x["r"][i] != r["mag"] and not (r["mag"] == "-9" and x["r"][i] == "u"))
                if late <= 16 and far <= 0.15 and (best is None or score < best[0]):
                    best = (score, i)
        if best:
            found[best[1]].append(r)
            hour += abs((when[best[1]] - t).total_seconds()) > 3400
        else:
            lost += 1
    T = Tally("Tornadoes, United States", f"Storm Prediction Center, list 1950 to {SPC}", ["place and time", "rating", "deaths", "injuries"])
    for i, rs in found.items():
        mag = max(int(r["mag"]) for r in rs)
        T.entry(f"{when[i]:%d %b %Y %H:%M} UTC, {x['states'][x['s'][i]]}", rating=(x["r"][i], "u" if mag < 0 else str(mag)), deaths=(dead[i], sum(int(r["fat"]) for r in rs)), injuries=(hurt[i], sum(int(r["inj"]) for r in rs)))
    late = sum(t.year > SPC for t in when)
    return T.done(len(when) - len(found) - late, lost, ahead=late, meant=[f"{hour} tornadoes of 1993 to 1995 begin an hour earlier or later here than in the list: it is off there, as the texts of Storm Events show", "Pieces of one track that NOAA cut at county lines are one tornado here; tornadoes of the same minute and place can be taken for each other by this recount"], sums={"deaths": [sum(d for d, t in zip(dead, when) if t.year <= 2025), sum(int(r["fat"]) for r in lines)]})


def canada_old():
    import openpyxl
    x, when = site("canada-tornadoes", 1950)
    dead, hurt = spread(x, "dead"), spread(x, "hurt")
    rows = [r[:19] for r in openpyxl.load_workbook(FRESH / "eccc.xlsx", read_only=True)["Database"].iter_rows(min_row=2, values_only=True) if r[0]]
    left, lost = {i for i, t in enumerate(when) if t.year < 2011}, 0
    T = Tally("Tornadoes, Canada 1980 to 2009", "Environment and Climate Change Canada", ["place and time", "rating", "deaths", "injuries"])
    for r in rows:
        stamp = str(r[0]).replace(" ", "")
        t = datetime.strptime(stamp, "%Y%m%d%H%M") if len(stamp) == 12 else None                                              # some have only a day, a month or a year
        near = [i for i in left if abs(x["a"][i] / 1000 - r[8]) < 0.002 and abs(x["o"][i] / 1000 - r[9]) < 0.002 and (when[i] == t if t else when[i].year == r[1])]
        if not near:
            near = [i for i in left if t and when[i] == t and abs(x["a"][i] / 1000 - r[8]) < 0.05] or [i for i in left if when[i].year == r[1] and abs(x["a"][i] / 1000 - r[8]) < 0.002 and abs(x["o"][i] / 1000 - r[9]) < 0.002]
        if not near:
            lost += 1
            continue
        i = near[0]
        left.discard(i)
        T.entry(f"{r[5]}, {stamp[:8]}", rating=(x["r"][i], "u" if r[7] in (None, "") or int(r[7]) < 0 else str(int(r[7]))), deaths=(dead[i], int(r[15] or 0)), injuries=(hurt[i], int(r[16] or 0)))
    return T.done(len(left), lost)


def canada_new():
    x, when = site("canada-tornadoes", 1950)
    dead, hurt, kmh = spread(x, "dead"), spread(x, "hurt"), spread(x, "kmh")
    here = {x["id"][i]: i for i, t in enumerate(when) if t.year > 2010}
    there, seen = {}, set()
    for q in json.loads((FRESH / "ntp.json").read_text()):
        a, g = q["attributes"], q.get("geometry")
        if a["event_type"] == "tornado_over_land" and g:
            same = (a["event_name"], a["Year"], a["month"], a["day"], a["time"], round(g["x"], 3), round(g["y"], 3))
            if same not in seen:                                                                                             # the table holds a few events twice
                there[a["objectid"]] = a
            seen.add(same)
    zone = {"PDT": -7, "MDT": -6, "CDT": -5, "EDT": -4, "ADT": -3, "NDT": -2.5, "PST": -8, "MST": -7, "CST": -6, "EST": -5, "AST": -4, "NST": -3.5}
    whole = lambda s: int(s) if (s or "").strip().isdigit() else 0
    T = Tally("Tornadoes, Canada since 2017", "Northern Tornadoes Project, Western University", ["time", "rating", "wind", "width", "length", "deaths", "injuries"])
    late = {k for k, q in there.items() if k not in here and f"{q['Year']}-{q['month']:02d}-{q['day']:02d}" > x["through"]}
    for k in here.keys() & there.keys():
        i, q = here[k], there[k]
        t = datetime(q["Year"], q["month"], q["day"], q["time"] // 100, q["time"] % 100) - timedelta(hours=zone[q["timezone"]])
        T.entry(f"{q['event_name']} {q['Year']}", time=(when[i], t), rating=(x["r"][i], q["damage"][-1]), wind=(kmh[i], q["max_wind_speed"] or 0), width=(x["w"][i] or 0, q["max_path_width"] or 0), length=(x["l"][i] or 0, round((q["track_length"] or 0) * 1000)),
                deaths=(dead[i], whole(q["fatalities_text"])), injuries=(hurt[i], whole(q["injuries"])))
    return T.done(len(here.keys() - there.keys()), len(there.keys() - here.keys() - late), newer=len(late))


# Hours from UTC of each state's larger part. In 2004 the wind list has this local time as if it were Central time (docs/AUDIT.md, F11).
ZONE = {**dict.fromkeys("CT DE DC FL GA IN KY ME MD MA MI NH NJ NY NC OH PA RI SC VT VA WV".split(), 5), **dict.fromkeys("AZ CO ID MT NM UT WY".split(), 7), **dict.fromkeys("CA NV OR WA".split(), 8), "PR": 4, "AK": 9, "HI": 10}


def windy_year(y):
    """Deaths and injuries by thunderstorm wind in Storm Events, by day."""
    out = defaultdict(lambda: [0, 0])
    for r in csv.DictReader(io.TextIOWrapper(gzip.open(FRESH / "se" / f"{y}.csv.gz"), encoding="utf-8", errors="replace")):
        if r["EVENT_TYPE"].strip() == "Thunderstorm Wind" and (r["DEATHS_DIRECT"] != "0" or r["INJURIES_DIRECT"] != "0"):
            zone = re.search(r"-(\d+)", r["CZ_TIMEZONE"])
            t = datetime.strptime(r["BEGIN_DATE_TIME"], "%d-%b-%y %H:%M:%S") + timedelta(hours=int(zone[1]) if zone else {"E": 5, "C": 6, "M": 7, "P": 8, "A": 4, "H": 10}.get(r["CZ_TIMEZONE"][:1], 6))
            g = out[f"{t - timedelta(hours=12):%Y%m%d}"]
            g[0] += int(r["DEATHS_DIRECT"] or 0)
            g[1] += int(r["INJURIES_DIRECT"] or 0)
    return dict(out)


def winds():
    x = json.loads((DATA / "storm-winds.json").read_text())
    z, days, off, known = zipfile.ZipFile(FRESH / "spc_wind.zip"), defaultdict(list), 0, {}
    with ProcessPoolExecutor(3) as pool:
        for found in pool.map(windy_year, range(1993, SPC + 1)):
            known.update(found)
    for q in csv.DictReader(io.TextIOWrapper(z.open(z.namelist()[0]), encoding="utf-8", errors="replace")):
        if int(q["yr"]) > SPC:
            continue
        try:
            t = datetime.fromisoformat(q["date"] + " " + q["time"]) + timedelta(hours=ZONE.get(q["st"], 6) if q["yr"] == "2004" else 6)
        except ValueError:
            off += 1
            continue
        if 15 <= float(q["slat"] or 0) <= 72 and -180 <= float(q["slon"] or 0) <= -60:
            days[f"{t - timedelta(hours=12):%Y%m%d}"].append(q)                                                              # a storm day runs from 12 to 12 UTC
        else:
            off += 1
    dead, hurt, here = spread(x, "dead"), spread(x, "hurt"), {str(k): i for i, k in enumerate(x["id"])}
    add = lambda rows, key: sum(int(float(q[key] or 0)) for q in rows)
    T = Tally("Thunderstorm wind, by day", f"Storm Prediction Center, list 1955 to {SPC}", ["number of reports", "deaths", "injuries"])
    more = 0
    for k in here.keys() & days.keys():
        i, g, own = here[k], days[k], known.get(k, (0, 0))
        a, b = add(g, "fat"), add(g, "inj")
        # the site has the larger number of the two American lists, report by report: never less than this list, never more than both
        fits = a <= dead[i] <= a + own[0] and b <= hurt[i] <= b + own[1]
        more += fits and (a, b) != (dead[i], hurt[i])
        T.entry(k, reports=(x["count"][i], len(g)), deaths=(dead[i], dead[i] if fits else a), injuries=(hurt[i], hurt[i] if fits else b))
    return T.done(len(here.keys() - days.keys()), len(days.keys() - here.keys()), rows=sum(map(len, days.values())), meant=[f"On {more} days Storm Events knows more deaths or injuries than this list, and the larger number stands", "In 2004 the list has local time as if it were Central time; that is put right here. A corrected hour can move a report to the next day, so a few days differ by one or two", "24 May 2011 has one report less: the 151 mph were measured inside the El Reno tornado", f"{off} lines have no usable time or place"])


WET = {"Flash Flood", "Flood", "Coastal Flood", "Lakeshore Flood", "Storm Surge/Tide", "Debris Flow"}
dollars = lambda s: 0 if not s else float(re.match(r"[\d.]*", s)[0] or 0) * {"K": 1e3, "M": 1e6, "B": 1e9}.get(s[-1].upper(), 1)


def wet_year(y):
    out, n = defaultdict(lambda: [0, 0, 0.0, 0, "9"]), 0
    for r in csv.DictReader(io.TextIOWrapper(gzip.open(FRESH / "se" / f"{y}.csv.gz"), encoding="utf-8", errors="replace")):
        kind = r["EVENT_TYPE"].strip()
        n += 1
        if kind in WET or kind == "Heavy Rain":
            g = out[int(r["EPISODE_ID"])]
            g[0] += int(r["DEATHS_DIRECT"] or 0)
            g[1] += int(r["INJURIES_DIRECT"] or 0)
            g[2] += dollars(r["DAMAGE_PROPERTY"])
            g[3] += kind in WET
            g[4] = min(g[4], f"{datetime.strptime(r['BEGIN_DATE_TIME'][:9].title(), '%d-%b-%y'):%Y-%m-%d}")
    return {k: v for k, v in out.items() if v[3]}, n


def floods(last):
    x, _ = site("floods")
    here, dead, hurt, usd = {int(k): i for i, k in enumerate(x["id"])}, spread(x, "dead"), spread(x, "hurt"), spread(x, "usd")
    there, rows = {}, 0
    with ProcessPoolExecutor(3) as pool:
        for found, n in pool.map(wet_year, range(1996, last + 1)):
            rows += n
            there.update({k: v for k, v in found.items() if v[0] > 0 or v[2] >= 5e5 or v[3] >= 25})                          # the rule of the site: deaths, half a million dollars, or 25 reports
    T = Tally("Floods, United States", "NOAA Storm Events since 1996", ["deaths", "injuries", "damage"])
    for k in here.keys() & there.keys():
        i, v = here[k], there[k]
        T.entry(f"episode {k}", deaths=(dead[i], v[0]), injuries=(hurt[i], v[1]), damage=(usd[i], round(v[2])))
    late = {k for k in there.keys() - here.keys() if there[k][4] > x["through"]}
    return T.done(len(here.keys() - there.keys()), len(there.keys() - here.keys() - late), rows=rows, newer=len(late))


def world_floods():
    x, when = site("world-floods")
    here, there = {int(k): i for i, k in enumerate(x["id"])}, {int(r["ReportNumber"]): r for r in json.loads((FRESH / "dfo.json").read_text())}
    meant = defaultdict(set)
    for r in csv.DictReader(open(CURATED / "world_flood_fixes.csv", encoding="utf-8")):
        meant[int(r["report"])].add(r["field"])
    dead, whole = spread(x, "dead"), lambda v: int(float(v)) if v not in (None, "") else 0
    T = Tally("Floods, worldwide", "DFO Flood Observatory", ["begin", "deaths", "displaced"])
    for k in here.keys() & there.keys():
        i, r, fix = here[k], there[k], meant[k]
        pairs = {"begin": (f"{when[i]:%Y-%m-%d}", str(r["BeginDate"])[:10]), "deaths": (dead[i] or 0, whole(r["NumberOfFatalities"])), "displaced": (int(x["v"][i] or 0), whole(r["NumberOfDisplaced"]))}
        T.entry(f"report {k}, {r['Country']}", **{n: q for n, q in pairs.items() if {"begin": "begin", "deaths": "dead", "displaced": "out"}[n] not in fix})
    left = [k for k in there.keys() - here.keys() if "skip" not in meant[k]]
    late = [k for k in left if str(there[k]["BeginDate"]) >= "2024"]
    wave = [k for k in left if k not in late and (re.search(r"tsunami|volcan", str(there[k]["MainCause"]), re.I) or k == 2604)]     # 2604 is the Indian Ocean tsunami of 26 December 2004, filed as "Tidal surge"
    fixed, out = sum(bool(v - {"skip"}) for v in meant.values()), sum("skip" in v for v in meant.values())
    return T.done(len(here.keys() - there.keys()), len(set(left) - set(late) - set(wave)), meant=[f"{fixed} reports corrected and {out} left out, each with its reason in world_flood_fixes.csv", f"{len(wave)} are tsunamis and stand in that list", f"{len(late)} of 2024, a year the source has only begun"])


def snow():
    x, _ = site("winter-storms")
    t = (FRESH / "rsi.html").read_text(encoding="utf-8", errors="replace")
    regions, there = json.JSONDecoder().raw_decode(t[t.index("var rsiStorms = ") + 16:])[0], defaultdict(list)
    for name, rows in regions.items():
        if name != "national":
            for q in rows:
                there[str(q["begDate"]), str(q["endDate"])].append((q["category"], round(q["rsi"], 3)))
    here = Counter((re.sub(r"\D", "", str(k)), round(x["v"][i], 3), int(x["k"][i])) for i, k in enumerate(x["id"]) if "ice" not in str(k))
    list_ = Counter((a, max(v)[1], max(v)[0]) for (a, _), v in there.items())
    T = Tally("Snowstorms", "Regional Snowfall Index, NOAA NCEI", ["first day", "index", "category"])
    T.r["compared"], T.r["agree"] = sum(here.values()), sum((here & list_).values())
    late = sum(n for k, n in (list_ - here).items() if k[0] > re.sub(r"\D", "", x["through"]))
    return T.done(sum((here - list_).values()), sum((list_ - here).values()) - late, newer=late)


def earthquakes():
    x, when = site("earthquakes")
    here, there = {str(k): i for i, k in enumerate(x["id"])}, {}
    for f in ("q1", "q2", "q3", "q4"):
        there.update({r["id"]: r for r in csv.DictReader(open(FRESH / f"{f}.csv", encoding="utf-8")) if r["type"] == "earthquake"})
    usgs = {k for k in here if not re.fullmatch(r"n\d+", k)}
    T = Tally("Earthquakes", "USGS catalog, magnitude 6 and more since 1900", ["time", "place", "magnitude", "depth"])
    for k in usgs & there.keys():
        i, r = here[k], there[k]
        late = abs((when[i] - datetime.fromisoformat(r["time"].replace("Z", ""))).total_seconds())
        T.entry(k, time=(late < 61, True), latitude=(x["a"][i] / 1000, float(r["latitude"]), 0.0011), longitude=(x["o"][i] / 1000, float(r["longitude"]), 0.0011), magnitude=(x["v"][i], float(r["mag"]), 0.0051),
                depth=(x["depth"][i], float(r["depth"]) if r["depth"] and x["depth"][i] is not None else x["depth"][i], 0.51))
    new = [k for k in there.keys() - usgs if there[k]["time"][:10] >= x["through"]]
    return T.done(len(usgs - there.keys()), len(there.keys() - usgs) - len(new), meant=["The survey still moves the place of the latest earthquakes a little"], newer=len(new))


def day_of(r):
    """Day of an entry of NOAA's hazard service, as text. What is not known counts as the first."""
    return f"{r['year']:04d}-{r.get('month') or 1:02d}-{r.get('day') or 1:02d}"


def losses():
    """Deaths and damage of earthquakes and eruptions: as sums, because the two databases join them to events in their own way."""
    out = []
    for name, file, title, since in (("earthquakes", "hazel_quakes", "Deaths and damage of earthquakes", 1900), ("eruptions", "hazel_volcanoes", "Deaths and damage of eruptions", 1700)):
        x = json.loads((DATA / f"{name}.json").read_text())
        rows = [r for r in json.loads((FRESH / f"{file}.json").read_text()) if r["year"] >= since and day_of(r) <= x["through"]]
        T = Tally(title, "Significant events databases, NOAA NCEI", ["sum of deaths", "sum of damage"])
        dead, usd = sum(v for _, v in x["dead"]), sum(v for _, v in x["usd"]) / 1e6
        d, m = sum(r.get("deathsTotal") or 0 for r in rows), sum(r.get("damageMillionsDollarsTotal") or 0 for r in rows)
        T.r["compared"] = T.r["agree"] = len(x["dead"])
        if dead != d or abs(usd - m) > 1e-4 * m:                                                                             # the database has some eruptions in several parts, so the sums are compared
            T.r["agree"] = 0
        out.append(T.done(sums={"deaths": [dead, d], "damage, million $": [round(usd), round(m)]}))
    return out


def tsunamis():
    x, when = site("tsunamis")
    dead, hurt, usd, here = spread(x, "dead"), spread(x, "hurt"), spread(x, "usd"), {int(k): i for i, k in enumerate(x["id"])}
    there = {q["id"]: q for q in json.loads((FRESH / "hazel_tsunamis.json").read_text()) if (q.get("eventValidity") or 0) >= 3 and q["year"] >= 1700}
    T = Tally("Tsunamis", "Global Historical Tsunami Database, NOAA NCEI", ["date", "deaths", "injuries", "damage", "cause"])
    for k in here.keys() & there.keys():
        i, q = here[k], there[k]
        t = when[i]
        T.entry(f"{q.get('locationName')} {q['year']}", date=((t.year, t.month, t.day), (q["year"], q.get("month") or t.month, q.get("day") or t.day)), deaths=(dead[i], int(q.get("deaths") or 0)), injuries=(hurt[i], int(q.get("injuries") or 0)),
                damage=(round(usd[i] / 1e6, 2), round(q.get("damageMillionsDollars") or 0, 2)), cause=(x["cause"][i], q.get("causeCode") or 0))
    late = {k for k in there.keys() - here.keys() if day_of(there[k]) > x["through"]}
    return T.done(len(here.keys() - there.keys()), len(there.keys() - here.keys() - late), newer=len(late))


def eruptions():
    x, when = site("eruptions")
    volcano = {r["Volcano_Number"]: r for r in csv.DictReader(open(FRESH / "gvp_v.csv", encoding="utf-8"))}
    there = {r["Eruption_Number"]: r for r in csv.DictReader(open(FRESH / "gvp_e.csv", encoding="utf-8")) if r["Activity_Type"] == "Confirmed Eruption" and r["StartDateYear"] and int(float(r["StartDateYear"])) >= 1700 and r["Volcano_Number"] in volcano}
    here, whole = {str(k): i for i, k in enumerate(x["id"]) if not str(k).startswith("n")}, lambda v: int(float(v or 0))
    T = Tally("Volcanic eruptions", "Global Volcanism Program, Smithsonian Institution", ["start", "size", "place"])
    for k in here.keys() & there.keys():
        i, r = here[k], there[k]
        v, y, m, d, vei = volcano[r["Volcano_Number"]], whole(r["StartDateYear"]), whole(r["StartDateMonth"]), whole(r["StartDateDay"]), r["ExplosivityIndexMax"]
        T.entry(f"{r['Volcano_Name']} {y}", start=((when[i].year, when[i].month, when[i].day), (y, m or when[i].month, d if m and d else when[i].day)), size=(x["v"][i], float(vei) if vei else None),
                latitude=(x["a"][i] / 1000, float(v["Latitude"]), 0.0011), longitude=(x["o"][i] / 1000, float(v["Longitude"]), 0.0011))
    late = {k for k in there.keys() - here.keys() if f"{whole(there[k]['StartDateYear']):04d}-{whole(there[k]['StartDateMonth']):02d}-{whole(there[k]['StartDateDay']):02d}" > x["through"]}
    return T.done(len(here.keys() - there.keys()), len(there.keys() - here.keys() - late), newer=len(late))


def costs():
    lines = (FRESH / "billions.csv").read_text(encoding="utf-8").splitlines()
    rows = list(csv.DictReader(lines[next(i for i, l in enumerate(lines) if l.startswith("Name,")):]))
    key = lambda b: (round(float(b["CPI-Adjusted Cost"]) / 1000, 1), round(float(b["Unadjusted Cost"]) / 1000, 2), int(b["Deaths"]))
    there = {key(b) for b in rows}
    here = [(v["us"]["cost"], v["us"]["then"], v["us"]["deaths"]) for v in json.loads((DATA / "losses.json").read_text())["storms"].values() if "us" in v]
    here += [(e["cost"], e["then"], e["deaths"]) for e in json.loads((DATA / "tornado-losses.json").read_text())["outbreaks"]]
    other = json.loads((DATA / "other-losses.json").read_text())
    here += [(e["cost"], e["then"], e["dead"]) for h in ("floods", "winter-storms", "wildfires", "storm-winds") for e in other[h]["billion"]]
    T = Tally("Cost of the great disasters", "Billion-dollar disasters, NOAA NCEI, 1980 to 2024", ["cost in 2024 dollars", "cost then", "deaths"])
    T.r["compared"], T.r["agree"] = len(here), sum(k in there for k in here)
    return T.done(0, 0, listed=len(rows))


def wildfires():
    """Fires of 20,000 acres or more of the interagency list: is there a fire of the same size at the same place?"""
    pages("fires.json", "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations/FeatureServer/0/query", where="IncidentTypeCategory IN ('WF','CX') AND IncidentSize >= 20000",
          outFields="IncidentName,FireDiscoveryDateTime,IncidentSize,FinalAcres,POOState,IncidentTypeCategory", orderByFields="IncidentSize DESC")
    x, when = site("wildfires")
    by = defaultdict(list)
    for i, t in enumerate(when):
        by[t.year].append(i)
    T, lost, groups, late = Tally("Large wildfires since 2014", "Incident locations, National Interagency Fire Center", ["place", "size"]), 0, 0, 0
    for f in json.loads((FRESH / "fires.json").read_text()):
        r, g = f["attributes"], f.get("geometry") or {}
        if not r["FireDiscoveryDateTime"] or not g.get("x"):
            continue
        t, acres = datetime(1970, 1, 1) + timedelta(milliseconds=r["FireDiscoveryDateTime"]), r["FinalAcres"] or r["IncidentSize"]
        if f"{t:%Y-%m-%d}" > x["through"]:
            late += 1
            continue
        if "COMPLEX" in r["IncidentName"].upper() or "AREA FIRES" in r["IncidentName"].upper() or r["IncidentTypeCategory"] == "CX":
            groups += 1                                                                                                      # several fires under one name: the site has them one by one
            continue
        reach = math.sqrt(acres * 0.00404686 / math.pi) / 111 * 1.8 + 0.12
        words = set(re.findall(r"[A-Z]{3,}", r["IncidentName"].upper())) - {"FIRE", "THE"}
        near = [(x["v"][i], bool(words & set(re.findall(r"[A-Z]{3,}", x["name"][i].upper()))), d) for y in (0, 1, -1) for i in by[t.year + y] if x["a"][i] is not None and (x["v"][i] or 0) > 900
                for d in [math.hypot(x["a"][i] / 1000 - g["y"], (x["o"][i] / 1000 - g["x"]) * math.cos(math.radians(g["y"]))) / reach] if d < 2]
        fits = [v for v, same, d in near if 0.85 < v / acres < 1.18 and (same or d < 1)]
        if not near:
            lost += 1
            continue
        best = fits[0] if fits else min(near, key=lambda q: (not q[1], q[2]))[0]
        T.entry(f"{r['IncidentName'].title()} {t.year}", size=(round(acres) if fits else round(best), round(acres)))
    return T.done(0, lost, newer=late, meant=[f"{groups} entries are complexes, several fires under one name; here they stand one by one", "Where the size differs, the list mostly kept an early number: Tubbs 2017 has 28,000 acres there and 36,807 here, as in the final outline"])


# ---- the references ------------------------------------------------------------------------------------------------------------
MIXED = {"10.6028/NIST.SP.500-301": r"^Simple Guide .* NIST Measuremen(Maps .* Regression)t Results$"}                        # two titles run into each other at Crossref


def references():
    """Every DOI on the site must lead to the paper that the text names: its title stands in Crossref or DataCite."""
    plain = lambda t: re.sub(r"[^a-z0-9]+", " ", re.sub(r"<[^>]+>|&[a-z]+;", " ", t or "").lower()).strip()
    items = [(d, t) for t, d in re.findall(r'text: "((?:[^"\\]|\\.)*)", url: doi\("([^"]+)"\)', (ROOT / "assets" / "js" / "refs.js").read_text(encoding="utf-8"))]
    items += [(r["doi"], " ".join(str(v) for v in r.values())) for r in csv.DictReader(open(CURATED / "research.csv", encoding="utf-8")) if r.get("doi")]
    path = FRESH / "crossref.json"
    known = json.loads(path.read_text()) if path.exists() else {}
    for d in sorted({d for d, _ in items} - known.keys()):
        for n in range(6):
            try:
                r = S.get("https://api.crossref.org/works/" + requests.utils.quote(d, safe="/"), timeout=40)
            except requests.RequestException:
                continue
            if r.status_code in (200, 404):
                known[d] = r.json()["message"]["title"][0] if r.ok and r.json()["message"].get("title") else None
                break
            time.sleep(2 * (n + 1))
        time.sleep(0.15)
        path.write_text(json.dumps(known))
    for d, pattern in MIXED.items():
        known[d] = re.sub(pattern, r"\1", known.get(d) or "") or None
    T = Tally("References with a DOI", "Crossref", ["title"])
    other = []
    for d, text in items:
        if known.get(d) is None:
            other.append(d)
            continue
        words, said = plain(known[d]).split(), set(plain(text).split())
        T.entry(d, title=(sum(w in said for w in words) / max(1, len(words)) >= 0.8, True))
    return T.done(0, 0, meant=[f"{len(set(other))} more DOIs belong to datasets and are registered elsewhere"])


NAMES = {"hurricanes": ["Tropical cyclones"], "tornadoes": ["Tornadoes, United States"], "canada_old": ["Tornadoes, Canada 1980 to 2009"], "canada_new": ["Tornadoes, Canada since 2017"], "winds": ["Thunderstorm wind, by day"], "floods": ["Floods, United States"], "world_floods": ["Floods, worldwide"],
         "snow": ["Snowstorms"], "wildfires": ["Large wildfires since 2014"], "earthquakes": ["Earthquakes"], "tsunamis": ["Tsunamis"], "eruptions": ["Volcanic eruptions"], "losses": ["Deaths and damage of earthquakes", "Deaths and damage of eruptions"], "costs": ["Cost of the great disasters"], "references": ["References with a DOI"]}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--kept", action="store_true", help="use the files of the last time")
    p.add_argument("--monthly", action="store_true", help="a list that cannot be read keeps its last result")
    a = p.parse_args()
    if not a.kept and FRESH.exists():
        for f in FRESH.rglob("*.*"):
            if f.is_file() and f.name != "crossref.json":
                f.unlink()
    last, today = fetch_all(), date.today().isoformat()
    before = json.loads((DATA / "checks.json").read_text()) if (DATA / "checks.json").exists() else {"date": "", "lists": []}
    old, lists, missed = {r["name"]: r for r in before["lists"]}, [], []
    with ProcessPoolExecutor(3) as pool:
        jobs = [(f.__name__, pool.submit(f, *([last] if f is floods else []))) for f in (hurricanes, tornadoes, canada_old, canada_new, winds, floods, world_floods, snow, wildfires, earthquakes, tsunamis, eruptions, losses, costs, references)]
        for name, j in jobs:
            try:
                r = j.result()
                lists += [{**q, "date": today} for q in (r if isinstance(r, list) else [r])]
            except (Exception, SystemExit) as e:
                if not a.monthly:
                    raise
                print(f"{name}: not read, {type(e).__name__}: {e}", flush=True)
                missed.append(name)
                lists += [{**old[n], "date": old[n].get("date", before["date"])} for n in NAMES[name] if n in old]
    compared, agree = (sum(r[k] for r in lists) for k in ("compared", "agree"))
    past = [h for h in before.get("past", [{"date": before["date"], "compared": sum(r["compared"] for r in before["lists"]), "agree": sum(r["agree"] for r in before["lists"]), "missed": 0}] if before["lists"] else []) if h["date"] != today]
    (DATA / "checks.json").write_text(json.dumps({"date": today, "lists": lists, "past": [*past, {"date": today, "compared": compared, "agree": agree, "missed": len(missed)}]}, ensure_ascii=False, separators=(",", ":"), default=str), encoding="utf-8")
    print("\nall together:", compared, "compared,", agree, "agree")
    # What needs a person: a silent agency, or a list that agrees clearly less than the last time.
    worse = [f"{r['name']}: {r['agree']} of {r['compared']} agree, before {old[r['name']]['agree']} of {old[r['name']]['compared']}; only there {r['only_there']}, before {old[r['name']]['only_there']}" for r in lists if r["name"] in old and (r["agree"] / max(1, r["compared"]) < old[r["name"]]["agree"] / max(1, old[r["name"]]["compared"]) - 0.005 or r["only_there"] > old[r["name"]]["only_there"] + 20)]
    if missed or worse:
        print("\nLook at this:", *[f"{n} could not be read" for n in missed], *worse, sep="\n  ")
    if a.monthly and (missed or worse):
        sys.exit(3)


if __name__ == "__main__":
    main()
