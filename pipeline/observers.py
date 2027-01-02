"""
Places that observe the air, for the section "The air around it" on event pages -> data/airports.json, data/balloons.json

    python pipeline/observers.py            # a minute or two; asks the archive of Iowa State University whether it has each balloon station

Airports: station history of NOAA's Integrated Surface Database, those of the United States, Canada and Mexico north of 24 N with a code
of four letters. Balloons: station list of NOAA's Integrated Global Radiosonde Archive, their code through the WMO number with the table
of stations in MetPy, because many balloons rise at a weather office and not at the airport (Nashville: KOHX). The page asks
Iowa's archive (Iowa Environmental Mesonet) for the observations themselves, where American airports go by three letters.
"""
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor

import pandas as pd
import requests

from common import DATA, RAW

AGENT = {"User-Agent": "natural-hazards-record research script"}
HISTORY = "https://www.ncei.noaa.gov/pub/data/noaa/isd-history.csv"
BALLOONS = "https://www.ncei.noaa.gov/pub/data/igra/igra2-station-list.txt"
CODES = "https://raw.githubusercontent.com/Unidata/MetPy/main/staticdata/stations.txt"
IOWA = "https://mesonet.agron.iastate.edu/cgi-bin/request/raob.py"


def keep(url, path):
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        r = requests.get(url, headers=AGENT, timeout=90)
        r.raise_for_status()
        path.write_bytes(r.content)
    return path


def history():
    d = pd.read_csv(keep(HISTORY, RAW / "isd" / "isd-history.csv"), dtype=str).dropna(subset=["LAT", "LON"])
    d["lat"], d["lon"], d["first"], d["last"] = d["LAT"].astype(float), d["LON"].astype(float), d["BEGIN"].str[:4].astype(int), d["END"].str[:4].astype(int)
    return d


def airports(d):
    s = d[d["ICAO"].fillna("").str.fullmatch(r"[A-Z][A-Z0-9]{3}") & d["CTRY"].isin(["US", "CA", "MX", "RQ", "VQ", "GQ", "CQ", "AQ"]) & d["lat"].gt(13) & (d["CTRY"].ne("MX") | d["lat"].gt(24)) & ~(d["lat"].eq(0) & d["lon"].eq(0))].copy()
    s = s.sort_values("last").groupby("ICAO").agg(name=("STATION NAME", "last"), state=("STATE", "last"), land=("CTRY", "last"), lat=("lat", "last"), lon=("lon", "last"), first=("first", "min"), last=("last", "max")).reset_index()
    s["id"] = s["ICAO"].where(~(s["ICAO"].str.startswith("K") & s["land"].eq("US")), s["ICAO"].str[1:])
    return [[r.id, str(r.name).title().replace("'S ", "'s "), "" if r.state != r.state else r.state, round(r.lat, 3), round(r.lon, 3), r.first, r.last] for r in s.sort_values("id").rename(columns={"name": "name_"}).rename(columns={"name_": "name"}).itertuples(index=False)]


def answers(job):
    """Does the archive have this station? Asked for three days of April in several of its years, because many stations have gaps."""
    icao, first, last = job
    for year in dict.fromkeys(y for y in (2015, 2000, 1985, 1970, min(last - 1, 2025), (max(first, 1950) + last) // 2) if max(first, 1946) <= y <= last):
        for _ in range(4):
            try:
                r = requests.get(IOWA, params={"station": icao, "sts": f"{year}-04-14T00:00Z", "ets": f"{year}-04-17T00:00Z"}, headers=AGENT, timeout=60)
            except requests.RequestException:
                r = None
            if r is not None and r.status_code == 200:
                break
            time.sleep(2)
        if r is not None and r.ok and r.text.count("\n") > 10:
            return True
    return False


def codes():
    """Code, WMO number, position and whether it is a weather office, from the table in MetPy."""
    out = []
    for line in keep(CODES, RAW / "igra" / "metpy_stations.txt").read_text(encoding="latin-1").splitlines():
        if len(line) > 80 and line[20:24].strip() and line[39:41].strip().isdigit() and line[20:24].strip().isalnum():
            lat = (int(line[39:41]) + int(line[42:44]) / 60) * (1 if line[44] == "N" else -1)
            lon = (int(line[47:50]) + int(line[51:53]) / 60) * (1 if line[53] == "E" else -1)
            out.append((line[20:24], line[32:37].strip(), lat, lon, line[71] == "X", line[77] == "F"))
    return pd.DataFrame(out, columns=["id", "wmo", "lat", "lon", "balloon", "office"])


def balloons():
    rows = []
    for line in keep(BALLOONS, RAW / "igra" / "igra2-station-list.txt").read_text().splitlines():
        if line[:3] not in ("USM", "CAM", "MXM", "RQM", "GQM") or not line[12:30].strip():
            continue
        lat, lon, name, first, last = float(line[12:20]), float(line[21:30]), line[41:71].strip(), int(line[72:76]), int(line[77:81])
        if last >= 1960 and lat > 13 and abs(lon) <= 180:
            place = re.sub(r"\s+(UA|A|UP|AWOS A|WSMO|AP|ARPT)$", "", re.split(r"[/;,]", name)[0].strip()).title()
            rows.append((line[6:11], f"{place}, {line[38:40]}" if line[38:40].strip() else place, round(lat, 3), round(lon, 3), first, last))
    b, c = pd.DataFrame(rows, columns=["wmo", "name", "lat", "lon", "first", "last"]), codes()
    path = RAW / "igra" / "answers.json"
    known = json.loads(path.read_text()) if path.exists() else {}
    wanted = []
    for r in b.itertuples():
        near = ((c["lat"] - r.lat) ** 2 + ((c["lon"] - r.lon) * 0.75) ** 2) ** 0.5
        some = pd.concat([c[c["wmo"].eq(r.wmo)].sort_values("balloon", ascending=False), c[c["office"] & near.lt(0.35)]])
        wanted.append(list(dict.fromkeys(some["id"])))
    jobs = [(i, r.first, r.last) for r, w in zip(b.itertuples(), wanted) for i in w if f"{i} {r.wmo}" not in known]
    names = [f"{i} {r.wmo}" for r, w in zip(b.itertuples(), wanted) for i in w if f"{i} {r.wmo}" not in known]
    with ThreadPoolExecutor(6) as pool:
        for name, yes in zip(names, pool.map(answers, jobs)):
            known[name] = yes
            path.write_text(json.dumps(known))
    out = {}
    for r, w in zip(b.itertuples(), wanted):
        code = next((i for i in w if known.get(f"{i} {r.wmo}")), None)
        if code and (code not in out or out[code][5] < r.last):
            out[code] = [code, r.name, r.lat, r.lon, r.first, r.last]
    print("balloon stations", len(b), "| with a code that Iowa's archive knows", len(out))
    print("current stations without one:", ", ".join(f"{r.name} {r.wmo}" for r, w in zip(b.itertuples(), wanted) if r.last >= 2024 and not any(known.get(f"{i} {r.wmo}") for i in w)))
    return [out[k] for k in sorted(out)]


if __name__ == "__main__":
    d = history()
    for name, rows, columns in (("airports", airports(d), ["id", "name", "state", "lat", "lon", "first year", "last year"]), ("balloons", balloons(), ["id", "name", "lat", "lon", "first year", "last year"])):
        path = DATA / f"{name}.json"
        path.write_text(json.dumps({"columns": columns, "rows": rows}, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
        print(name, len(rows), round(path.stat().st_size / 1e3), "KB", rows[:2], rows[len(rows) // 2])
