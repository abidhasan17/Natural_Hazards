"""
Was the forecast right? Every evening's forecast is kept as it was shown and graded when the day is over.

    python pipeline/forecast_grade.py OUT          # grades what can be graded: OUT/kept/* against what came, into OUT/record.json
    python pipeline/forecast_grade.py OUT --late   # only looks whether the marks keep up, and ends with an error if they do not

  rain        radar and gauges of NOAA MRMS at 1,967 towns, 24 hours to 12 UTC
  snow        National Snowfall Analysis of NOAA's National Water Center at the same towns
  gusts       airports, from the Iowa Environmental Mesonet of Iowa State University
  storms      radar echo of 40 dBZ over 10 km2 or more within 25 miles, NOAA MRMS, a picture every half hour
  severe wind local storm reports of the Storm Prediction Center and gusts of 50 kt or more at airports

A day runs from 12 to 12 UTC. OUT/graded/<date>.json holds what came, for the map that lays it over the forecast.
"""
import argparse
import csv
import gzip
import io
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

import eccodes as ec
import numpy as np
from scipy.ndimage import map_coordinates

from forecast import LEARNED, ROOT, get
from gusts import near_boxes, radar, storms_near

MESONET = "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?"
EDGES = [0, 0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95, 1.001]                # said "20%": between 15 and 25
SEVERE_EDGES = [0, 0.02, 0.05, 0.1, 0.2, 0.3, 0.45, 1.001]
LEFT_OUT = {"MWN", "0CO", "MYP", "C99", "CCU", "EDJ"}                                         # mountain tops, and a sensor that jumps


# ---- what came -----------------------------------------------------------------------------------------------------
def rain(day, lat, lon):
    """Inches of water in the 24 hours to 12 UTC of a date, at places. None if the file is not there yet."""
    try:
        raw = gzip.decompress(get(f"https://noaa-mrms-pds.s3.amazonaws.com/CONUS/MultiSensor_QPE_24H_Pass2_00.00/{day:%Y%m%d}/MRMS_MultiSensor_QPE_24H_Pass2_00.00_{day:%Y%m%d}-120000.grib2.gz"))
    except FileNotFoundError:
        return None
    h = ec.codes_new_from_message(raw)
    v = ec.codes_get_values(h).reshape(ec.codes_get(h, "Nj"), ec.codes_get(h, "Ni"))
    n, w = ec.codes_get(h, "latitudeOfFirstGridPointInDegrees"), ec.codes_get(h, "longitudeOfFirstGridPointInDegrees") - 360
    ec.codes_release(h)
    v = v[np.round((n - lat) * 100).astype(int), np.round((lon - w) * 100).astype(int)]
    return np.where(v < 0, np.nan, v / 25.4)


def snow(day, lat, lon):
    """Inches of new snow in the 24 hours to 12 UTC of a date."""
    import rasterio
    try:
        with rasterio.open(io.BytesIO(get(f"https://www.nohrsc.noaa.gov/snowfall_v2/data/{day:%Y%m}/sfav2_CONUS_24h_{day:%Y%m%d}12.tif"))) as f:
            v, t = f.read(1), f.transform
    except FileNotFoundError:
        return None
    v = v[((lat - t.f) / t.e).astype(int), ((lon - t.c) / t.a).astype(int)]
    return np.where(v < 0, np.nan, v)


def gusts(a, b):
    """[(name, latitude, longitude, strongest gust in mph)] of the airports of the mainland between two times."""
    q = "&".join(f"data={v}" for v in ("gust", "peak_wind_gust", "sknt")) + f"&sts={a:%Y-%m-%dT%H:%MZ}&ets={b:%Y-%m-%dT%H:%MZ}&tz=Etc/UTC&format=onlycomma&latlon=yes&missing=empty&trace=0.0001&report_type=3&report_type=4"
    best = {}
    for r in csv.DictReader(io.StringIO(get(MESONET + q).decode(errors="replace"))):
        try:
            la, lo, v = float(r["lat"]), float(r["lon"]), max(float(r[k]) for k in ("gust", "peak_wind_gust", "sknt") if r.get(k))
        except (TypeError, ValueError):
            continue
        if 24 < la < 50 and -125.5 < lo < -66 and v <= 100 and r["station"] not in LEFT_OUT and not r["station"].startswith("C"):       # C: Canada
            s = best.setdefault(r["station"], [la, lo, 0, 0])
            s[2], s[3] = max(s[2], v), s[3] + 1
    return [(k, v[0], v[1], v[2] * 1.150779) for k, v in best.items() if v[3] >= 12]


def reports(day):
    """Local storm reports of the Storm Prediction Center from 12 UTC of a date to 12 UTC of the next: [lat, lon, time, mph or 0, kind, place]."""
    out = []
    for kind in ("torn", "wind"):
        text = get(f"https://www.spc.noaa.gov/climo/reports/{day:%y%m%d}_rpts_{kind}.csv").decode(errors="replace")
        for r in csv.DictReader(io.StringIO(text)):
            try:
                la, lo = float(r["Lat"]), float(r["Lon"])
            except (KeyError, TypeError, ValueError):
                continue
            s = r.get("Speed") or ""
            out.append([la, lo, r["Time"], int(s) if s.isdigit() else 0, kind, f"{r['Location'].title()}, {r['State']}"])
    return out


# ---- a kept forecast -------------------------------------------------------------------------------------------------
class Kept:
    """One evening's forecast, read back from the files the page showed."""

    def __init__(self, path):
        self.path, self.info = path, json.loads((path / "forecast.json").read_text())
        read = lambda q, n, ny, nx: np.frombuffer(gzip.decompress((path / q["file"]).read_bytes()), "u1").reshape(n, len(q["layers"]), ny, nx)
        w, n, d, nx, ny = self.info["fine"]
        self.near, self.fine = read(self.info["near"], self.info["near"]["n"], ny, nx), (w, n, d)
        far = self.info["areas"]["mainland"]
        w, n, d, nx, ny = far["grid"]
        self.far, self.coarse = read(far, len(self.info["days"]), ny, nx), (w, n, d)

    def day(self, date):
        """How many days ahead this date was, 0 for the day it was made; None if the forecast does not hold the whole of it."""
        for i, q in enumerate(self.info["days"]):
            if q["date"] == date and q["from"] == f"{date}T12:00Z":
                return i
        return None

    def at(self, i, layer, lat, lon):
        """The values of a layer of day i at places, as a share, in inches or in mph."""
        close = self.info["days"][i]["near"]
        names, v, (w, n, d) = (self.info["near"]["layers"], self.near, self.fine) if close else (self.info["areas"]["mainland"]["layers"], self.far, self.coarse)
        if layer not in names:
            return None
        v = v[i, names.index(layer)].astype("f4")
        p = map_coordinates(np.where(v == 255, 0, v), [(n - lat) / d, (lon - w) / d], order=1, mode="nearest")
        return (p / 12) ** 2 / ROOT[layer] if layer in ROOT else p if layer in ("gust", "high") else p / 100


def honest(p, y, edges):
    """[cases, sum of the chances, how many came] for each size of the chance."""
    i = np.digitize(p, edges) - 1
    return [[int((i == j).sum()), round(float(p[i == j].sum()), 1), int(y[i == j].sum())] for j in range(len(edges) - 1)]


def grade(date, kept, L):
    """What came on a date, and the marks of every forecast that held it."""
    a = datetime.fromisoformat(date) + timedelta(hours=12)
    b = a + timedelta(hours=24)
    lat, lon = L["town_lat"], L["town_lon"]
    wet, white = rain(b, lat, lon), snow(b, lat, lon)
    if wet is None or white is None:
        return None, None
    wind, storm = gusts(a, b), reports(a)
    wla, wlo, top = (np.array([q[k] for q in wind]) for k in (1, 2, 3))
    near = lambda la, lo, la2, lo2: np.hypot((la[:, None] - la2) * 111.195, (lo[:, None] - lo2) * 111.195 * np.cos(np.radians(la[:, None]))) <= 40.2
    pla, plo, watched = L["place_lat"], L["place_lon"], L["place_watched"] >= 3
    hit = np.zeros(len(pla), bool)
    for la, lo in ((np.array([r[0] for r in storm if r[4] == "wind"]), np.array([r[1] for r in storm if r[4] == "wind"])), (wla[top >= 57.5], wlo[top >= 57.5])):
        if len(la):
            hit |= near(pla, plo, la, lo).any(axis=1)
    seen = storms_near(radar(a)[0], near_boxes(pla, plo)).any(axis=0)
    month, marks, first = a.month - 1, {}, None
    for f in kept:
        i = f.day(date)
        if i is None:
            continue
        m = {}
        for name, came, limit in (("rain", wet, 0.1), ("snow", white, 1.0)):
            ok, p = np.isfinite(came), f.at(i, name, lat, lon)
            y = came >= limit
            ref = L["usual_" + name][month] / 250
            m[name] = {"n": int(ok.sum()), "came": int(y[ok].sum()), "miss": round(float(np.mean((p[ok] - y[ok]) ** 2)), 5), "usual": round(float(np.mean((ref[ok] - y[ok]) ** 2)), 5), "bins": honest(p[ok], y[ok], EDGES)}
        g, h = f.at(i, "gust", wla, wlo), f.at(i, "high", wla, wlo)
        m["gust"] = {"n": len(top), "miss": round(float(np.abs(g - top).mean()), 2), "bias": round(float((g - top).mean()), 2), "over": round(float((top > h).mean()), 3)}
        p = f.at(i, "severe", pla, plo)
        if p is not None:
            r = [q for q in storm if q[4] == "wind"]
            there = f.at(i, "severe", np.array([q[0] for q in r]), np.array([q[1] for q in r])) if r else np.array([])
            m["severe"] = {"n": int(watched.sum()), "came": int(hit[watched].sum()), "bins": honest(p[watched], hit[watched], SEVERE_EDGES), "reports": len(r), "at": [round(float(v), 2) for v in there], "top": round(float(p.max()), 2)}
            s = f.at(i, "storm", pla, plo)
            m["storm"] = {"n": len(s), "came": int(seen.sum()), "miss": round(float(np.mean((s - seen) ** 2)), 5), "bins": honest(s, seen, EDGES)}
        m["made"] = f.info["made"]
        marks[str(i)] = m
        if i == 1 or (first is None and i == 0):
            first = (f, i)
    if not marks:
        return None, None
    f, i = first if first else (kept[-1], None)
    shown = {"date": date, "reports": storm, "towns": [np.round(lat, 2).tolist(), np.round(lon, 2).tolist()], "storms": [[round(float(o), 2), round(float(p), 2)] for o, p, s in zip(pla, plo, seen) if s], "rain": [None if np.isnan(v) else round(float(v), 2) for v in wet], "snow": [None if np.isnan(v) else round(float(v), 1) for v in white],
             "gusts": [[round(q[1], 2), round(q[2], 2), round(q[3])] for q in wind]}
    if first:
        shown.update(made=f.info["made"], kept=f.path.name, day=i)
    return marks, shown


def run(out, now):
    L, path = dict(np.load(LEARNED)), out / "record.json"
    record = json.loads(path.read_text()) if path.exists() else {"days": {}}
    kept = [Kept(p) for p in sorted((out / "kept").glob("*")) if (p / "forecast.json").exists()]
    for date in sorted({q["date"] for f in kept for q in f.info["days"]}):
        over = datetime.fromisoformat(date) + timedelta(hours=36)
        if date in record["days"] or now < over + timedelta(hours=3):
            continue
        try:
            marks, shown = grade(date, kept, L)
        except Exception as e:                                     # a source that does not answer must not hold up the other days; it is asked again next time
            print("not graded yet:", date, repr(e)[:200], flush=True)
            continue
        if marks is None:
            continue
        record["days"][date] = marks
        (out / "graded").mkdir(exist_ok=True)
        (out / "graded" / f"{date}.json").write_text(json.dumps(shown, separators=(",", ":")))
        print("graded", date, {k: (m["rain"]["miss"], m["rain"]["usual"], m["gust"]["miss"]) for k, m in marks.items()}, flush=True)
    for old in sorted((out / "graded").glob("*.json"))[:-8]:
        old.unlink()
    record["shown"] = [p.stem for p in sorted((out / "graded").glob("*.json"))]
    path.write_text(json.dumps(record, separators=(",", ":")))


def late(out, now):
    """Days that ended more than five days ago and still have no marks. Then something is broken, not only slow."""
    path = out / "record.json"
    done = json.loads(path.read_text())["days"] if path.exists() else {}
    days = {q["date"] for f in (out / "kept").glob("*/forecast.json") for q in json.loads(f.read_text())["days"]}
    return sorted(d for d in days if d not in done and now > datetime.fromisoformat(d) + timedelta(hours=36, days=5))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("out", type=Path)
    p.add_argument("--late", action="store_true", help="do not grade, only say which days should have been graded long ago")
    a, now = p.parse_args(), datetime.now(timezone.utc).replace(tzinfo=None)
    if a.late:
        days = late(a.out, now)
        raise SystemExit(f"Without marks although over for days: {', '.join(days)}. See what the step before said about them." if days else 0)
    run(a.out, now)
