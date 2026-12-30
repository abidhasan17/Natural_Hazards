"""
Tracks: IBTrACS v04r01 (NOAA NCEI) -> the JSON files the website reads.

    python pipeline/tracks.py                      # downloads IBTrACS if needed
    python pipeline/tracks.py --csv some_file.csv  # use a file you already have

Writes
    data/storms.json          one entry per storm, stored as columns
    data/seasons/<year>.json  every best-track point of that season
    data/tracks.bin           all positions and winds, packed for the site search

Winds are the USA best-track values (NHC, CPHC, JTWC): 1-minute sustained, 10 m,
in knots. Other agencies average over longer periods, so their winds are lower for
the same storm. They are used only for storms where the USA record has no wind, or
misses most of the storm: 10-minute winds are divided by 0.93 (Harper et al. 2010,
WMO/TD-No. 1555, over the sea) and India's 3-minute winds are kept as they are.
Those storms carry "from": agency, and the site says so.

Pressures come from the responsible WMO agency first, then from the USA record.
"""
import argparse
import csv
import json
import struct
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

from common import CURATED, DATA, RAW, download, write_json
from geography import PlaceFinder

URL = ("https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-"
       "stewardship-ibtracs/v04r01/access/csv/ibtracs.ALL.list.v04r01.csv")

BASINS = ["NA", "EP", "WP", "NI", "SI", "SP", "SA"]
QUAD = ["NE", "SE", "SW", "NW"]
RADII = [f"USA_R{k}_{q}" for k in (34, 50, 64) for q in QUAD]
NUMERIC = ["LAT", "LON", "WMO_WIND", "WMO_PRES", "DIST2LAND", "USA_WIND", "USA_PRES",
           "USA_POCI", "USA_RMW", "USA_EYE"] + RADII
TEXT = ["SID", "SEASON", "BASIN", "NAME", "ISO_TIME", "NATURE", "WMO_AGENCY",
        "TRACK_TYPE", "USA_AGENCY", "USA_ATCF_ID", "USA_RECORD", "USA_STATUS"]

# Stages that do not count toward peak wind or ACE: extratropical, remnant low,
# disturbance, wave.
NOT_TROPICAL = {"EX", "ET", "PT", "LO", "DB", "WV", "DS"}
KT34 = 34
TEN_MINUTE = {"tokyo", "bom", "nadi", "wellington", "reunion"}
TO_ONE_MINUTE = 1 / 0.93
# Cyclone Tracy: the USA record stops hours before Darwin. Use Australia's.
PREFER_WMO = {"1974354S08135"}


def read_ibtracs(path):
    """IBTrACS has a units row under the header, and 'NA' is a basin, not a blank."""
    df = pd.read_csv(path, usecols=TEXT + NUMERIC, skiprows=[1], dtype=str,
                     keep_default_na=False, low_memory=False)
    for c in NUMERIC:
        df[c] = pd.to_numeric(df[c].str.strip(), errors="coerce")
    for c in TEXT:
        df[c] = df[c].str.strip()
    df["SEASON"] = df["SEASON"].astype(int)
    df["time"] = pd.to_datetime(df["ISO_TIME"], utc=True)

    # Spur tracks are alternative positions of storms already on a main track.
    df = df[~df["TRACK_TYPE"].str.contains("spur", case=False)]

    # IBTrACS interpolates to 3 hours. Keep the synoptic points (00, 06, 12, 18 UTC)
    # and the special records of the best track (L = landfall, and so on).
    synoptic = (df["time"].dt.hour % 6 == 0) & (df["time"].dt.minute == 0)
    df = df[synoptic | (df["USA_RECORD"] != "")]
    df["LON"] = (df["LON"] + 180) % 360 - 180
    return df.sort_values(["SID", "time"]).reset_index(drop=True)


def category(kt):
    """Saffir-Simpson category from the 1-min wind. 0 = tropical storm, -1 = depression."""
    if np.isnan(kt):
        return None
    return int(np.searchsorted([34, 64, 83, 96, 113, 137], round(kt), side="right")) - 1


def great_circle_km(lat1, lon1, lat2, lon2):
    p1, p2 = np.radians(lat1), np.radians(lat2)
    a = (np.sin((p2 - p1) / 2) ** 2
         + np.cos(p1) * np.cos(p2) * np.sin(np.radians(lon2 - lon1) / 2) ** 2)
    return 2 * 6371.0 * np.arcsin(np.sqrt(a))


def choose_wind(g, tropical):
    """USA winds, unless they cover less than 60 % of what the WMO agency reported."""
    usa, wmo = g["USA_WIND"].values, g["WMO_WIND"].values.copy()
    have = lambda v: int((np.isfinite(v) & tropical).sum())
    if have(usa) >= 0.6 * have(wmo) and g["SID"].iloc[0] not in PREFER_WMO:
        return usa, ""
    ten = g["WMO_AGENCY"].isin(TEN_MINUTE).values
    wmo[ten] = wmo[ten] * TO_ONE_MINUTE
    return wmo, next(a for a in g["WMO_AGENCY"] if a)


def ints(values, scale=1):
    """Numbers for JSON: rounded integers, None where missing."""
    return [None if np.isnan(v) else int(round(v * scale)) for v in values]


def common_names():
    """Names people use for storms from before naming, from curated/names.csv."""
    with open(CURATED / "names.csv", encoding="utf-8") as f:
        return {r["sid"]: r["name"] for r in csv.DictReader(f)}


def clean_name(raw):
    raw = raw.replace("_", " ").strip()
    if raw in ("", "UNNAMED", "NOT NAMED", "NONAME"):
        return ""
    return " / ".join(p.strip().title() for p in raw.split(":"))


def between(a, b, f):
    """Linear between two values. When one is missing, the other, if it is the nearer end."""
    if np.isfinite(a) and np.isfinite(b):
        return a + f * (b - a)
    return b if f > 0.5 else a


def marked_abroad(season):
    """Years in which HURDAT2 marks landfalls outside the United States (its format notes, 2019)."""
    return 1951 <= season <= 1965 or season >= 1991


def landfalls(g, hours, wind, pres, places):
    """
    The best track of the Atlantic and East Pacific marks landfalls with an 'L'. It does so
    for the United States in nearly every year, and elsewhere only in the years above.
    Where marks are missing, a landfall is the point where the track crosses a coast,
    with the wind interpolated between best-track points.
    """
    lat, lon, season = g["LAT"].values, g["LON"].values, int(g["SEASON"].iloc[0])
    marks = np.flatnonzero(g["USA_RECORD"].values == "L")
    found = [(hours[i], lat[i], lon[i], wind[i], pres[i], "best track") for i in marks]
    hurdat = g["USA_AGENCY"].str.contains("hurdat").any()
    if not (hurdat and marked_abroad(season)):
        for i in range(len(g) - 1):
            hit = places.first_coast_crossing(lat[i], lon[i], lat[i + 1], lon[i + 1])
            if hit is None:
                continue
            f, la, lo = hit
            t = hours[i] + f * (hours[i + 1] - hours[i])
            if any(abs(t - hours[k]) < 9 for k in marks) or (hurdat and season <= 1965 and places.in_states(la, lo)):
                continue
            found.append((t, la, lo, between(wind[i], wind[i + 1], f), between(pres[i], pres[i + 1], f), "computed"))

    rows, last = [], {}
    for t, la, lo, w, p, how in sorted(found):
        if np.isnan(w) or round(w) < KT34:
            continue
        place = places.name(la, lo)
        # Barrier islands and bays give several crossings of one coast in a few hours.
        if how == "computed" and place in last and t - last[place] < 12:
            continue
        last[place] = t
        rows.append({"t": round(float(t), 1), "lat": round(float(la), 2),
                     "lon": round(float(lo), 2), "w": int(round(w)),
                     "p": None if np.isnan(p) else int(round(p)), "place": place, "by": how})
    return rows


def one_storm(sid, g, places):
    """Everything the site shows about one storm, as (summary, record)."""
    t0 = g["time"].iloc[0]
    hours = ((g["time"] - t0).dt.total_seconds() / 3600).values
    lat, lon = g["LAT"].values, g["LON"].values
    wmo_w, wmo_p, usa_p = g["WMO_WIND"].values, g["WMO_PRES"].values, g["USA_PRES"].values
    pres = np.where(np.isfinite(wmo_p), wmo_p, usa_p)
    status = g["USA_STATUS"].where(g["USA_STATUS"] != "", g["NATURE"]).values
    tropical = ~np.isin(status, list(NOT_TROPICAL)) & (g["NATURE"].values != "ET")

    wind, borrowed = choose_wind(g, tropical)
    v = np.where(tropical, wind, np.nan)
    peak = float(np.nanmax(v)) if np.isfinite(v).any() else np.nan
    k = int(np.nanargmax(v)) if np.isfinite(v).any() else None
    pmin = float(np.nanmin(pres)) if np.isfinite(pres).any() else np.nan

    synoptic = ((g["time"].dt.hour % 6 == 0) & (g["time"].dt.minute == 0)).values
    counted = synoptic & (np.nan_to_num(v) >= KT34)
    ace = float((v[counted] ** 2).sum()) * 1e-4

    # Largest 24-hour strengthening between synoptic points.
    by_hour = dict(zip(hours[synoptic], v[synoptic]))
    rise = [by_hour[h + 24] - w for h, w in by_hour.items()
            if h + 24 in by_hour and np.isfinite(w) and np.isfinite(by_hour[h + 24])]

    basin = g["BASIN"].iloc[k if k is not None else 0]
    agency = g["WMO_AGENCY"][g["WMO_AGENCY"] != ""]
    falls = landfalls(g, hours, wind, pres, places)
    first = lambda c: next((x for x in g[c] if x), "")

    summary = {
        "sid": sid, "name": clean_name(first("NAME")) or AKA.get(sid, ""), "season": int(g["SEASON"].iloc[0]),
        "basin": basin if basin in BASINS else "SP",
        "start": t0.strftime("%Y-%m-%dT%H:%MZ"), "days": round(float(hours[-1]) / 24, 1),
        "w": None if np.isnan(peak) else int(round(peak)), "cat": category(peak),
        "p": None if np.isnan(pmin) else int(pmin),
        "ace": round(ace, 1),
        "ri": int(max(rise)) if rise else None,
        "km": int(great_circle_km(lat[:-1], lon[:-1], lat[1:], lon[1:]).sum()),
        "lf": max((f["w"] for f in falls), default=None),
        "at": None if k is None else round(float(hours[k]), 1),
        "aka": 1 if sid in AKA else 0,          # named by people, not by an agency
    }
    record = {
        "sid": sid, "name": summary["name"], "basin": summary["basin"],
        "atcf": first("USA_ATCF_ID"), "agency": first("USA_AGENCY"),
        "t0": t0.strftime("%Y-%m-%dT%H:%MZ"),
        "t": [round(float(h), 2) if h % 1 else int(h) for h in hours],
        "lat": ints(lat, 100), "lon": ints(lon, 100), "w": ints(wind), "p": ints(pres),
        "st": list(status), "land": ints(g["DIST2LAND"].values),
        "wmo": {"agency": agency.iloc[0] if len(agency) else "",
                "w": None if np.isnan(wmo_w).all() else int(np.nanmax(wmo_w)),
                "p": None if np.isnan(wmo_p).all() else int(np.nanmin(wmo_p))},
        "landfalls": falls,
    }
    if borrowed:
        record["from"] = borrowed
    if g["TRACK_TYPE"].str.contains("PROVISIONAL").any():
        record["provisional"] = True
    # The wind model pairs a wind with the pressure of the same agency.
    if not borrowed and np.nanmax(np.abs(np.where(np.isfinite(usa_p), usa_p - pres, 0))) > 0:
        record["pu"] = ints(usa_p)
    # Structure columns exist only for recent storms, so leave them out when empty.
    for key, col in (("rmw", "USA_RMW"), ("eye", "USA_EYE"), ("poci", "USA_POCI")):
        if g[col].notna().any():
            record[key] = ints(g[col].values)
    for kt in (34, 50, 64):
        cols = [f"USA_R{kt}_{q}" for q in QUAD]
        if (g[cols].fillna(0) > 0).any().any():
            record[f"r{kt}"] = [None if np.isnan(r).all() else [int(x) for x in np.nan_to_num(r)]
                                for r in g[cols].values]
    return summary, record


AKA = common_names()
_places = None


def _start_worker():
    global _places
    _places = PlaceFinder()


def _work(item):
    return one_storm(*item, _places)


def pack_tracks(records, path):
    """
    Layout, little-endian:
        uint32 number of storms, uint32 number of points
        uint32 first point of each storm (n + 1 values)
        then for every point: int16 lat x 100, int16 lon x 100,
        uint16 hours since the storm's first point x 10, uint8 wind in kt (255 = none)
    """
    column = lambda key: [v for r in records for v in r[key]]
    start = np.cumsum([0] + [len(r["t"]) for r in records])
    wind = [255 if w is None else min(w, 254) for w in column("w")]
    with open(path, "wb") as f:
        f.write(struct.pack("<II", len(records), int(start[-1])))
        f.write(start.astype("<u4").tobytes())
        f.write(np.array(column("lat"), "<i2").tobytes())
        f.write(np.array(column("lon"), "<i2").tobytes())
        f.write(np.round(np.array(column("t"), "f8") * 10).astype("<u2").tobytes())
        f.write(np.array(wind, "u1").tobytes())


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    ap.add_argument("--csv", type=Path, help="IBTrACS CSV already on disk")
    ap.add_argument("--out", type=Path, default=DATA)
    args = ap.parse_args()

    path = args.csv or download(URL, RAW / "ibtracs.ALL.v04r01.csv")
    df = read_ibtracs(path)
    print(f"{df.SID.nunique()} storms, {len(df)} points, seasons {df.SEASON.min()}-{df.SEASON.max()}")

    with ProcessPoolExecutor(max_workers=4, initializer=_start_worker) as pool:
        pairs = list(pool.map(_work, df.groupby("SID", sort=True), chunksize=200))
    pairs.sort(key=lambda sr: (sr[0]["season"], sr[0]["start"], sr[0]["sid"]))
    summaries = [s for s, _ in pairs]
    records = [r for _, r in pairs]

    (args.out / "seasons").mkdir(parents=True, exist_ok=True)
    columns = {k: [s[k] for s in summaries] for k in summaries[0]}
    # For counts by place: [storm number, place number, strongest wind there]
    shore = [{} for _ in records]
    for hits, r in zip(shore, records):
        for f in r["landfalls"]:
            hits[f["place"]] = max(f["w"], hits.get(f["place"], 0))
    names = sorted({name for hits in shore for name in hits})
    ashore = [[i, names.index(name), w] for i, hits in enumerate(shore) for name, w in hits.items()]
    last = df["time"].max()
    write_json(args.out / "storms.json", {
        "source": "IBTrACS v04r01, NOAA NCEI, doi:10.25921/82ty-9e16",
        "through": last.strftime("%Y-%m-%d"), "basins": BASINS, "columns": columns,
        "places": names, "ashore": ashore})
    for year in sorted({s["season"] for s in summaries}):
        write_json(args.out / "seasons" / f"{year}.json",
                   {"season": year, "storms": [r for s, r in pairs if s["season"] == year]})
    pack_tracks(records, args.out / "tracks.bin")
    print("written to", args.out)


if __name__ == "__main__":
    main()
