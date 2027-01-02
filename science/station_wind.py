"""
Measured gusts at 469 automated airports of the United States, 1997 to 2024 -> datasets/station-wind/data/

    python science/station_wind.py read      # reads 113 GB from NOAA's open archive, 20 to 30 minutes; can be stopped and resumed
    python science/station_wind.py make      # a minute

Every hour an airport sends a coded report (METAR). Its remarks have the strongest gust since the last one, with direction and minute:
"PK WND 28056/2217" is 56 knots from 280 degrees at 22:17 UTC, and the begin and end of thunder: "TSB05E30". So each gust can be
sorted by the kind of storm that made it, as Lombardo, Main and Simiu (2009) did: thunderstorm wind if it came within an hour of thunder
at the airport. Gusts within 300 km of the center of a tropical cyclone are a group of their own, the rest is large-scale wind.

These are observations of instruments at known places that are read every minute of the year. That is what an extreme value analysis
needs, and what storm reports are not.
"""
import io
import json
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
import requests

sys.path[:0] = [str(Path(__file__).resolve().parent.parent), str(Path(__file__).resolve().parent.parent / "pipeline")]
from common import RAW                                                                     # noqa: E402
from science.provenance import DATASETS                                                    # noqa: E402

HOME, KEPT, VERSION = DATASETS / "station-wind", RAW / "station_wind", "0.10.0"
YEARS = range(1997, 2025)
LIST = "https://www.ncei.noaa.gov/pub/data/noaa/isd-history.csv"
FILE = "https://noaa-global-hourly-pds.s3.amazonaws.com/{year}/{station}.csv"
AGENT = {"User-Agent": "natural-hazards-record research script"}
PEAK = re.compile(r"PK WND (\d{3})(\d{2,3})/(\d{2})?(\d{2})\b")
THUNDER = re.compile(r"\bTS((?:[BE]\d{2}(?:\d{2})?)+)")
MOMENT = re.compile(r"[BE](\d{4}|\d{2})")
BODY = re.compile(r" [-+]?TS[A-Z]*(?= )")                              # thunder at the airport itself, not VCTS


def stations():
    """Airports that were open in 1997 and still are, by the history file of the archive."""
    path = RAW / "isd" / "isd-history.csv"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(requests.get(LIST, headers=AGENT, timeout=90).content)
    s = pd.read_csv(path, dtype=str).dropna(subset=["LAT", "LON", "ICAO"])
    s = s[s["CTRY"].eq("US") & s["WBAN"].ne("99999") & (s["BEGIN"] <= "19980101") & (s["END"] >= "20241231")]
    return pd.DataFrame({"station": s["USAF"] + s["WBAN"], "icao": s["ICAO"], "name": s["STATION NAME"], "state": s["STATE"], "lat": s["LAT"].astype(float), "lon": s["LON"].astype(float), "elevation_m": pd.to_numeric(s["ELEV(M)"])}).drop_duplicates("icao").sort_values("icao").reset_index(drop=True)


def stamp(when, text):
    """'05' or '1905' in a report of `when` -> the time it means, which is never after the report."""
    at = when.replace(hour=int(text[:2]), minute=int(text[2:])) if len(text) == 4 else when.replace(minute=int(text))
    return at - (pd.Timedelta(days=1) if len(text) == 4 else pd.Timedelta(hours=1)) if at > when else at


def read(job):
    """One station and year: all peak winds, all moments with thunder, and how often the hourly wind had each direction and speed."""
    station, year = job
    path = KEPT / str(year) / f"{station}.npz"
    if path.exists():
        return 0
    path.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(4):
        try:
            r = requests.get(FILE.format(year=year, station=station), headers=AGENT, timeout=120)
            break
        except requests.RequestException:
            if attempt == 3:
                raise
    if r.status_code == 404:
        np.savez_compressed(path, hours=0)
        return 0
    r.raise_for_status()
    head = pd.read_csv(io.BytesIO(r.content[:20000].split(b"\n", 1)[0]), nrows=0).columns
    d = pd.read_csv(io.BytesIO(r.content), dtype=str, usecols=[c for c in ("DATE", "REPORT_TYPE", "WND", "REM", "MW1", "MW2", "MW3", "OC1") if c in head], keep_default_na=False)
    d = d.reindex(columns=[*d.columns, *({"REM", "WND"} - set(d.columns))], fill_value="")          # a year without any remark has no such column
    d = d[d["REPORT_TYPE"].str.strip().isin(["FM-15", "FM-16"])]
    when, rem = pd.to_datetime(d["DATE"]), d["REM"]
    # peak winds
    peaks = []
    for t, text in zip(when[rem.str.contains("PK WND", regex=False)], rem[rem.str.contains("PK WND", regex=False)]):
        m = PEAK.search(text)
        if m and int(m[4]) < 60 and (not m[3] or int(m[3]) < 24) and int(m[1]) <= 360:
            peaks.append((stamp(t, (m[3] or "") + m[4]), int(m[1]) % 360, int(m[2])))
    # thunder: begin and end in the remarks, thunder in the body of the report, and the weather codes of the archive
    storm = []
    some = rem.str.contains(r"\bTS[BE]", regex=True)
    for t, text in zip(when[some], rem[some]):
        for m in THUNDER.finditer(text):
            for q in MOMENT.finditer(m[1]):
                if int(q[1][-2:]) < 60 and (len(q[1]) == 2 or int(q[1][:2]) < 24):
                    storm.append(stamp(t, q[1]))
    body = rem.str.split(" RMK", n=1).str[0].str.contains(BODY)
    for c in ("MW1", "MW2", "MW3"):
        if c in d:
            body |= d[c].str[:2].isin(["17", "95", "96", "97", "98", "99"])
    storm.extend(when[body])
    # the wind of each hour: mean over two minutes at the time of the routine report
    w = d["WND"].str.split(",", expand=True).reindex(columns=range(5)).fillna("")
    speed = pd.to_numeric(w[3], errors="coerce")
    ok = d["REPORT_TYPE"].str.strip().eq("FM-15") & speed.lt(9999) & ~w[4].isin(["2", "3", "6", "7"])
    hourly = pd.DataFrame({"t": when[ok].dt.round("h"), "dir": pd.to_numeric(w[0][ok], errors="coerce"), "kt": (speed[ok] / 5.14444).round().astype(int), "how": w[2][ok]}).drop_duplicates("t")
    sector = np.where(hourly["kt"].eq(0) | hourly["how"].eq("C"), 36, np.where(hourly["dir"].gt(360) | hourly["dir"].isna(), 37, (hourly["dir"].fillna(0) / 10).round().astype(int) % 36))       # 36: calm, 37: variable
    table = np.zeros((12, 38, 80), np.uint16)
    np.add.at(table, (hourly["t"].dt.month.to_numpy() - 1, sector, np.minimum(hourly["kt"].to_numpy(), 79)), 1)
    total, number = np.zeros((12, 24)), np.zeros((12, 24), np.uint16)
    np.add.at(total, (hourly["t"].dt.month.to_numpy() - 1, hourly["t"].dt.hour.to_numpy()), hourly["kt"].to_numpy())
    np.add.at(number, (hourly["t"].dt.month.to_numpy() - 1, hourly["t"].dt.hour.to_numpy()), 1)
    # the strongest wind or gust in the body of each report, to see whether a peak stands alone
    gust = pd.to_numeric(d["OC1"].str.split(",").str[0], errors="coerce").where(lambda v: v < 9999) if "OC1" in d else pd.Series(np.nan, d.index)
    blow = (np.fmax(speed.where(speed < 9999), gust) / 5.14444).round(1)
    minute = lambda t: ((pd.DatetimeIndex(t) - pd.Timestamp("1970-01-01")) // pd.Timedelta(minutes=1)).to_numpy(np.int32)
    p = pd.DataFrame(peaks, columns=["t", "deg", "kt"]).drop_duplicates()
    np.savez_compressed(path, hours=len(hourly), peak_t=minute(p["t"]), peak_deg=p["deg"].to_numpy(np.int16), peak_kt=p["kt"].to_numpy(np.int16), thunder=np.unique(minute(storm)) if storm else np.zeros(0, np.int32), rose=table, hour_sum=total.astype(np.float32), hour_n=number, seen_t=minute(when), seen_kt=blow.fillna(-1).to_numpy(np.float32))
    return len(r.content)


def careful(job):
    """read(), but one bad file does not stop the others."""
    try:
        return read(job)
    except Exception as error:                                        # noqa: BLE001
        print("failed", job, type(error).__name__, str(error)[:100], flush=True)
        return 0


# ---- the daily archive ----------------------------------------------------------------------------------------------------------
BUCKET = "https://noaa-ghcn-pds.s3.amazonaws.com/"
ELEMENTS = {"WSF5": "strongest gust of the day", "WDF5": "its direction", "WT03": "thunder on that day", "PGTM": "its time"}


def daily(element, year):
    """One element of NOAA's Global Historical Climatology Network for the airports: station, date, value. Flagged values are dropped."""
    path = RAW / "ghcnd" / f"{element}_{year}.parquet"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        listing = requests.get(BUCKET, params={"list-type": 2, "prefix": f"parquet/by_year/YEAR={year}/ELEMENT={element}/"}, headers=AGENT, timeout=60).text
        ours = set("USW000" + stations()["station"].str[-5:])
        parts = [pd.read_parquet(io.BytesIO(requests.get(BUCKET + k, headers=AGENT, timeout=120).content)) for k in re.findall(r"<Key>([^<]+\.parquet)</Key>", listing)]
        d = pd.concat(parts) if parts else pd.DataFrame(columns=["ID", "DATE", "DATA_VALUE", "Q_FLAG"])
        d[d["ID"].isin(ours)].to_parquet(path)
    d = pd.read_parquet(path)
    d = d[d["Q_FLAG"].fillna("") == ""]
    return pd.DataFrame({"id": d["ID"], "date": pd.to_datetime(d["DATE"].astype(str)), "v": pd.to_numeric(d["DATA_VALUE"])}).drop_duplicates(["id", "date"])


# ---- what each airport needs ------------------------------------------------------------------------------------------------------
KNOT, LEAST = 1.943844 / 10, 30                                       # tenths of m/s in knots; days with less than 30 knots are not kept
SUMMITS = {"KMWN"}                                                    # Mount Washington: a mountain top says nothing about the land around


def zones_of(s):
    """Hours from UTC of each airport in standard time: that of its county in Storm Events."""
    import shapely
    from geography import atlas, decode_arcs, ring
    from science.us_tornado import zones
    topo = atlas("us-atlas", "counties-10m")
    arcs, codes, geoms = decode_arcs(topo), [], []
    for g in topo["objects"]["counties"]["geometries"]:
        for rings in ([g["arcs"]] if g["type"] == "Polygon" else g.get("arcs", [])):
            r = ring(arcs, rings[0])
            if len(r) > 3:
                codes.append(int(g["id"]))
                geoms.append(shapely.Polygon(r))
    tree = shapely.STRtree(geoms)
    near = np.array(codes)[tree.nearest(shapely.points(s["lon"], s["lat"]))]
    offset, state = {}, {}
    for (code, h), _ in zones().most_common():
        offset.setdefault(code, h)
        state.setdefault(code // 1000, h)
    return near, np.array([offset.get(c, state.get(c // 1000, round(o / 15))) for c, o in zip(near, s["lon"])])


def cyclone_hours(s, km=300):
    """Hours in which an airport lay within `km` of the center of a tropical cyclone of 34 knots or more, or of what became of it within a day."""
    import tornado_link as L
    t = pd.read_csv(RAW / "ibtracs.ALL.v04r01.csv", skiprows=[1], usecols=["SID", "NAME", "SEASON", "ISO_TIME", "LAT", "LON", "TRACK_TYPE", "NATURE", "USA_WIND", "WMO_WIND"], low_memory=False, keep_default_na=False)
    t["at"] = pd.to_datetime(t["ISO_TIME"])
    t = t[(t["at"] >= "1996-12-30") & ~t["TRACK_TYPE"].str.startswith("spur")].copy()
    for c in ("LAT", "LON", "USA_WIND", "WMO_WIND"):
        t[c] = pd.to_numeric(t[c], errors="coerce")
    t["kt"] = t["USA_WIND"].fillna(t["WMO_WIND"]).fillna(0)
    t = t[t["LAT"].between(5, 75)].sort_values(["SID", "at"])
    tropic = t["at"].where(t["NATURE"].isin(["TS", "SS", "DS"])).groupby(t["SID"]).ffill()
    t = t[(t["at"] - tropic) <= pd.Timedelta(hours=24)]
    rows = []
    for sid, g in t.groupby("SID"):
        h = (g["at"] - pd.Timestamp("1970-01-01")).dt.total_seconds().to_numpy() / 3600
        if len(g) < 2:
            continue
        every = np.arange(np.ceil(h[0]), np.floor(h[-1]) + 1)
        la, lo, kt = (np.interp(every, h, g[c].to_numpy(float)) for c in ("LAT", "LON", "kt"))
        for e, a, o, k in zip(every, la, lo, kt):
            if k >= 34:
                d = L.km(a, o, s["lat"].to_numpy(), s["lon"].to_numpy())
                for j in np.flatnonzero(d <= km):
                    rows.append((s["icao"].iloc[j], int(e), sid, f"{g['NAME'].iloc[0].title()} {g['SEASON'].iloc[0]}", round(float(d[j]), 1)))
    c = pd.DataFrame(rows, columns=["icao", "hour", "sid", "cyclone", "km"]).sort_values("km").drop_duplicates(["icao", "hour"])
    return {k: g.set_index("hour")[["sid", "cyclone", "km"]] for k, g in c.groupby("icao")}


def closest(t, moments):
    """Minutes from each time to the nearest of the moments; a very large number if there are none."""
    if not len(moments):
        return np.full(len(t), 10 ** 7)
    i = np.searchsorted(moments, t)
    return np.minimum(np.abs(t - moments[np.clip(i, 0, len(moments) - 1)]), np.abs(t - moments[np.clip(i - 1, 0, len(moments) - 1)]))


def airport(job):
    """
    The strongest gust of each day at one airport, with its witnesses, its time and the kind of storm.

    Two archives carry the same instrument: the daily one (G) and the coded reports with their peak wind (P) and the wind in their body
    (B, only at the time of the report). G counts if P says the same or B is at least 60% of it. If not, and there are reports, the coded
    peak is taken if B supports it. What nothing supports is doubtful.
    """
    q, offset, cyc, G, D, TH = job
    shift, rows, years = int(offset) * 60, [], []
    parts = [np.load(KEPT / str(y) / f"{q['station']}.npz") for y in YEARS]
    have = [d for d in parts if "peak_t" in d]
    grab = lambda k: np.concatenate([d[k] for d in have]).astype(float) if have else np.zeros(0)
    pt, pk, pd_, th, bt, bk = (grab(k) for k in ("peak_t", "peak_kt", "peak_deg", "thunder", "seen_t", "seen_kt"))
    o = np.argsort(pt, kind="stable")
    pt, pk, pd_ = pt[o], pk[o], pd_[o]
    good = pk <= 150
    pt, pk, pd_ = pt[good], pk[good], pd_[good]
    o = np.argsort(bt, kind="stable")
    bt, bk, th = bt[o], bk[o], np.sort(th)
    day = lambda t: ((t + shift) // 1440).astype(int)
    epoch = pd.Timestamp("1970-01-01")
    P, B = (pd.DataFrame({"d": day(t), "i": np.arange(len(t)), "kt": v}).sort_values("kt", kind="stable").drop_duplicates("d", keep="last").set_index("d") for t, v in ((pt, pk), (bt, bk)))
    g = pd.DataFrame({"g": G * KNOT, "deg": D.reindex(G.index)})
    g.index = ((g.index - epoch) // pd.Timedelta(days=1)).astype(int)
    t = g.join(P.rename(columns={"i": "pi", "kt": "p"}), how="outer").join(B.rename(columns={"i": "bi", "kt": "b"}), how="left")
    t["b"] = t["b"].where(t["b"] >= 0)
    gv, pv, bv = t["g"].to_numpy(), t["p"].to_numpy(), t["b"].fillna(0).to_numpy()
    agree, body_g, body_p = np.abs(gv - pv) <= 4, bv >= 0.6 * gv, bv >= 0.6 * pv
    reports = ~np.isnan(pv) | (bv > 0)
    stormy = closest(np.where(np.isnan(t["pi"]), 0, pt[t["pi"].fillna(0).astype(int)]) if len(pt) else np.zeros(len(t)), th) <= 60
    lonely = (bv < 0.35 * np.fmax(gv, pv)) & ~stormy                   # a gust with hardly any wind around it and no thunder: birds do that to sonic sensors
    value, how = np.full(len(t), np.nan), np.full(len(t), "", object)
    for k, v, name in ((agree & ~lonely, gv, "both archives"), (body_g, gv, "daily archive and wind in the reports"), (body_p | (stormy & ~np.isnan(pv) & (pv <= 2.5 * np.maximum(bv, 20))), pv, "coded report"), (~reports & (gv <= 60), gv, "daily archive only"), (np.isnan(gv) & ~np.isnan(pv), pv, "doubtful"), (~np.isnan(gv), gv, "doubtful")):
        use = (how == "") & k & ~np.isnan(v)
        # a coded peak that is well above a supported daily value and has strong wind around it is the better one
        value[use], how[use] = v[use], name
    better = np.isin(how, ["both archives", "daily archive and wind in the reports"]) & (pv > gv + 4) & body_p
    value[better], how[better] = pv[better], "coded report"
    t["kt"], t["evidence"] = value, how
    t = t[t["kt"] >= LEAST].copy()
    # when: the coded peak of the same strength, else the report with the strongest wind
    pi, bi = t["pi"].fillna(-1).astype(int).to_numpy(), t["bi"].fillna(-1).astype(int).to_numpy()
    at = np.where((pi >= 0) & (np.abs(t["p"] - t["kt"]) <= 4), pt[np.maximum(pi, 0)] if len(pt) else np.nan, np.where((bi >= 0) & (t["b"] >= 0.6 * t["kt"]), bt[np.maximum(bi, 0)] if len(bt) else np.nan, np.nan))
    known = ~np.isnan(at)
    deg = np.where((pi >= 0) & (np.abs(t["p"] - t["kt"]) <= 4), pd_[np.maximum(pi, 0)] if len(pt) else np.nan, t["deg"])
    thunder = np.where(known, closest(np.where(known, at, 0), th), np.nan)
    dates = pd.DatetimeIndex(epoch + pd.to_timedelta(t.index, unit="D"))
    said = dates.isin(TH)                                             # the daily archive has thunder on that day
    hours = np.where(known, np.round(np.where(known, at, 0) / 60), t.index.to_numpy() * 24 + 12 - offset).astype(int)
    c = cyc.reindex(hours) if cyc is not None else pd.DataFrame({"sid": [None] * len(t), "cyclone": [None] * len(t), "km": np.nan})
    heard = np.isin(dates.year, np.unique((epoch + pd.to_timedelta(np.unique(th // 1440), unit="D")).year)) if len(th) else np.zeros(len(t), bool)      # years in which the reports mention thunder at all
    storm = np.where(c["sid"].notna(), "tropical cyclone", np.where((thunder <= 60) | (said & ~(known & heard & (thunder > 60) & (thunder < 1440))), "thunderstorm", "large-scale"))
    local = np.where(known, at + shift, (t.index.to_numpy() * 24 + 12) * 60.0)      # noon where nobody knows the time
    rows = pd.DataFrame({"icao": q["icao"], "date": dates, "time_utc": pd.to_datetime(np.where(known, at, np.nan), unit="m"), "time_local_standard": pd.to_datetime(local, unit="m"), "time_known": known, "direction_deg": deg, "speed_kt": np.round(t["kt"], 1).to_numpy(), "storm": storm, "thunder_min": np.where(thunder < 1440, thunder, np.nan), "thunder_day": said, "cyclone": c["cyclone"].fillna("").to_numpy(), "cyclone_km": c["km"].to_numpy(),
                         "evidence": t["evidence"].to_numpy(), "doubtful": t["evidence"].eq("doubtful").to_numpy(), "daily_kt": t["g"].round(1).to_numpy(), "coded_kt": t["p"].to_numpy(), "report_kt": t["b"].round(1).to_numpy()})
    thunder_days = pd.Series(np.unique(day(th))).pipe(lambda v: (epoch + pd.to_timedelta(v, unit="D")).dt.year.value_counts()) if len(th) else pd.Series(dtype=int)
    by_day, by_year = pd.Series(1, pd.DatetimeIndex(G.index)).groupby(lambda d: d.year).sum(), pd.Series(1, pd.DatetimeIndex(TH)).groupby(lambda d: d.year).sum() if len(TH) else pd.Series(dtype=int)
    for y, d in zip(YEARS, parts):
        days = int(by_day.get(y, 0))
        years.append({"icao": q["icao"], "year": y, "days_with_a_gust": days, "complete": days >= 347, "hours_with_wind": int(d["hours"]), "thunder_days_reports": int(thunder_days.get(y, 0)), "thunder_days_daily": int(by_year.get(y, 0))})
    rose = sum(d["rose"].astype(np.int64) for d in have) if have else np.zeros((12, 38, 80), np.int64)
    clock = np.stack([sum(d["hour_sum"].astype(float) for d in have), sum(d["hour_n"].astype(float) for d in have)]) if have else np.zeros((2, 12, 24))
    return rows, years, rose, clock


# ---- witnesses from outside ---------------------------------------------------------------------------------------------------------
def _windy(path):
    d = pd.read_csv(path, compression="gzip", dtype=str, keep_default_na=False, low_memory=False, usecols=["EVENT_TYPE", "STATE_FIPS", "BEGIN_DATE_TIME", "END_DATE_TIME", "MAGNITUDE"])
    return d[d["EVENT_TYPE"].str.strip().isin(["High Wind", "Strong Wind", "Hurricane", "Hurricane (Typhoon)", "Tropical Storm", "Winter Storm", "Blizzard"])]


def witnesses(p, s):
    """
    Is there a sign of a strong gust outside the instrument? Broken sensors send 134 knots on a quiet day, and both archives repeat it.
    From 40 knots on, a gust needs the strongest two-minute wind of the day to be at least 45% of it, and one of these:

    neighbor      one of the five nearest airports within 250 km has at least 60% of it on that day
    storm report  a report of thunderstorm wind within 50 km on that day, with at least 70% of it (a report of damage counts as 50 knots)
    high wind     Storm Events has high wind, a winter storm or a tropical storm in the state on that day, with at least 75% of it (without a speed: 48 knots)
    cyclone       a tropical cyclone within 300 km, up to 130 knots
    steady wind   the mean wind of the whole day is at least 30% of it; only up to 80 knots, because it comes from the same instrument

    Near a tropical cyclone the day itself may be incomplete, because power or instrument failed. Then its two-minute wind says nothing. So
    there a gust counts if a neighbor has 60% of it and either the report itself or that two-minute wind does. (Marianna in Hurricane Michael,
    89 knots: the daily archive ends before it, the report of the National Hurricane Center has it.)
    """
    import tornado_link as L
    from science.provenance import files
    lat, lon, col = s["lat"].to_numpy(), s["lon"].to_numpy(), {c: k for k, c in enumerate(s["icao"])}
    nearest = [[q for q in np.argsort(d)[1:6] if d[q] <= 250] for d in (L.km(a, o, lat, lon) for a, o in zip(lat, lon))]
    v, where = p["speed_kt"].to_numpy(), p["icao"].map(col).to_numpy()
    rank = {d: k for k, d in enumerate(np.sort(p["date"].unique()))}
    row = p["date"].map(rank).to_numpy()

    def neighbors(trusted):
        """The strongest gust on that day at the nearest airports, of those that can be trusted."""
        a, best = np.zeros((len(rank), len(s))), np.zeros((len(rank), len(s)))
        a[row, where] = np.where(trusted, v, 0)
        for k, near in enumerate(nearest):
            if near:
                best[:, k] = a[:, near].max(1)
        return best[row, where]
    # high wind in the state
    with ProcessPoolExecutor(4) as pool:
        h = pd.concat(pool.map(_windy, [f for f in files("storm_events") if int(re.search(r"_d(\d{4})", f.name)[1]) >= 1997]))
    h["b"], h["e"] = (pd.to_datetime(h[c], format="%d-%b-%y %H:%M:%S").dt.normalize() for c in ("BEGIN_DATE_TIME", "END_DATE_TIME"))
    h["m"] = pd.to_numeric(h["MAGNITUDE"], errors="coerce").where(lambda m: m.between(20, 160), 48)
    h = h[(h["e"] - h["b"]).dt.days.between(0, 6)]
    span = pd.concat([h.assign(d=h["b"] + pd.Timedelta(days=k)) for k in range(7)])
    span = span[span["d"] <= span["e"]]
    state = span.groupby([span["STATE_FIPS"].astype(int), "d"])["m"].max().reindex(pd.MultiIndex.from_arrays([p["icao"].map(dict(zip(s["icao"], s["county_fips"] // 1000))), p["date"]])).to_numpy()
    # reports of thunderstorm wind near the airport
    r = pd.read_parquet(DATASETS / "us-thunderstorm-wind" / "data" / "reports.parquet", columns=["begin_local_standard", "lat", "lon", "speed_kt"]).dropna(subset=["lat"])
    r["d"] = r["begin_local_standard"].dt.normalize()
    r = {d: g[["lat", "lon", "speed_kt"]].to_numpy() for d, g in r[r["d"] >= "1997-01-01"].groupby("d")}
    report, dates = np.full(len(p), np.nan), p["date"].to_numpy()
    for k in np.flatnonzero(v >= 40):
        q = r.get(pd.Timestamp(dates[k]))
        if q is not None:
            close = L.km(lat[where[k]], lon[where[k]], q[:, 0], q[:, 1]) <= 50
            if close.any():
                report[k] = np.nanmax(np.r_[q[close, 2], 50])
    mean2, mean24 = p["wind2_kt"].to_numpy(), p["mean_kt"].to_numpy()
    signs = {"storm report": report >= 0.7 * v, "high wind": state >= 0.75 * v, "cyclone": p["storm"].eq("tropical cyclone").to_numpy() & (v <= 130), "steady wind": (mean24 >= 0.3 * v) & (v <= 80)}
    calm = np.isnan(mean2) | (mean2 >= 0.45 * v)
    alone = np.logical_or.reduce(list(signs.values())) & calm
    trusted = ~p["doubtful"].to_numpy() & ((v < 40) | alone)          # a broken instrument must not testify for another one
    for _ in range(3):
        signs["neighbor"] = neighbors(trusted) >= 0.6 * v
        trusted = ~p["doubtful"].to_numpy() & ((v < 40) | ((alone | signs["neighbor"]) & calm))
    names, hit = np.array(list(signs)), np.column_stack(list(signs.values()))
    enough = hit.any(1) & calm
    p["witness"] = [", ".join(names[q]) if w >= 40 else "" for q, w in zip(hit, v)]
    p["doubtful"] = p["doubtful"] | ((v >= 40) & ~enough)
    saved = p["doubtful"].to_numpy() & (v >= 40) & signs["cyclone"] & signs["neighbor"] & (np.fmax(p["report_kt"].to_numpy(), mean2) >= 0.6 * v)
    p.loc[saved, "doubtful"] = False
    p.loc[saved & p["evidence"].eq("doubtful"), "evidence"] = "daily archive and its two-minute wind"
    return p


# ---- changes of the instrument --------------------------------------------------------------------------------------------------------
def regimes(p):
    """
    When the instrument of each airport changed, and by how much its gusts did.

    The strongest two-minute wind does not care how a gust is averaged. So the ratio of gust to two-minute wind, on days with large-scale
    wind of 30 to 50 knots, is a property of the instrument and its surroundings. Where it jumps, the instrument, its filter or its place
    changed. The day series is cut where the two sides differ most, again and again, as long as a cut is beyond doubt (t > 6, at least 2%,
    at least 40 such days on each side). The part that holds July 2013 is the reference: sonic sensors with 3-second gusts, in the years
    in which the ratio was steady across the network. DeGaetano, Spaccio and Fernandez-Caban (2026, 10.1175/JAMC-D-25-0168.1) found the
    same two waves with another method in one-minute data: cups to sonic sensors in the mid-2000s, and from 2018 on another model of
    sonic sensor.
    """
    out = []
    use = p[p["storm"].eq("large-scale") & ~p["doubtful"] & p["speed_kt"].between(30, 50) & p["wind2_kt"].gt(12)]
    for icao, g in use.groupby("icao"):
        x, days = np.log((g["speed_kt"] / g["wind2_kt"]).to_numpy()), g["date"].to_numpy()
        keep = np.abs(x - np.median(x)) < 0.45
        x, days = x[keep], days[keep]

        def cut(a, b):
            n = b - a
            if n < 80:
                return []
            c, k = np.cumsum(x[a:b]), np.arange(40, n - 39)
            left, right = c[k - 1] / k, (c[-1] - c[k - 1]) / (n - k)
            spread = np.sqrt(max(1e-9, np.var(x[a:b]) - np.max(k * (n - k) / n ** 2 * (right - left) ** 2)))
            t = np.abs(right - left) / spread * np.sqrt(k * (n - k) / n)
            q = int(np.argmax(t))
            if t[q] < 6 or abs(right[q] - left[q]) < 0.02:
                return []
            m = a + int(k[q])
            return [*cut(a, m), m, *cut(m, b)]
        edges = [0, *cut(0, len(x)), len(x)] if len(x) else []
        parts = [{"icao": icao, "from": days[a] if a else np.datetime64("1900-01-01"), "days": b - a, "gust_ratio": float(np.exp(x[a:b].mean()))} for a, b in zip(edges, edges[1:])]
        if parts:
            ref = max((q for q in parts if q["from"] <= np.datetime64("2013-07-01")), key=lambda q: q["from"], default=parts[0])["gust_ratio"]
            out += [{**q, "factor": round(ref / q["gust_ratio"], 4)} for q in parts]
    return pd.DataFrame(out)


def adjust(p, r):
    """Gusts as the instrument of the reference years would have shown them. The reported value stays beside it."""
    p = p.sort_values(["icao", "date"], kind="stable").reset_index(drop=True)
    factor = np.ones(len(p))
    parts = dict(list(r.groupby("icao")))
    for icao, rows in p.groupby("icao").indices.items():
        if icao in parts:
            q = parts[icao]
            factor[rows] = q["factor"].to_numpy()[np.searchsorted(q["from"].to_numpy(), p["date"].to_numpy()[rows], "right") - 1]
    p["adjusted_kt"] = (p["speed_kt"] * factor).round(1)
    return p


def make():
    from concurrent.futures import ThreadPoolExecutor
    s = stations()
    s = s[~s["icao"].isin(SUMMITS)].reset_index(drop=True)
    s["ghcn"] = "USW000" + s["station"].str[-5:]
    wanted = ("WSF5", "WDF5", "WT03", "WSF2", "AWND")
    with ThreadPoolExecutor(16) as pool:                              # loads what is not there yet
        list(pool.map(lambda j: daily(*j), [(e, y) for e in wanted for y in YEARS]))
    G, D, TH, M2, M24 = ({k: g.set_index("date")["v"].sort_index() for k, g in pd.concat([daily(e, y) for y in YEARS], ignore_index=True).groupby("id")} for e in wanted)
    days = pd.Series({k: int((v.groupby(v.index.year).size() >= 347).sum()) for k, v in G.items()})
    s = s[s["ghcn"].map(days).fillna(0) >= 10].reset_index(drop=True)
    s["county_fips"], s["utc_offset_standard_h"] = zones_of(s)
    cyc, none = cyclone_hours(s), pd.Series(dtype=float)
    jobs = [(q, q["utc_offset_standard_h"], cyc.get(q["icao"]), G[q["ghcn"]], D.get(q["ghcn"], none), TH.get(q["ghcn"], none).index) for q in s.to_dict("records")]
    with ProcessPoolExecutor(4) as pool:
        made = list(pool.map(airport, jobs, chunksize=8))
    peaks = []
    for q, m in zip(s["ghcn"], made):
        t = m[0]
        t["wind2_kt"], t["mean_kt"] = ((M.get(q, none) * KNOT).reindex(t["date"]).round(1).to_numpy() for M in (M2, M24))
        t["wind2_kt"] = t["wind2_kt"].where(t["wind2_kt"] <= t["speed_kt"] + 0.5)          # a mean above the gust is an error of the archive: 131 days, 60 of them in 1997, most with the same 86 knots
        peaks.append(t)
    peaks = witnesses(pd.concat(peaks, ignore_index=True), s)
    changes = regimes(peaks)
    return s, adjust(peaks, changes), pd.DataFrame([y for m in made for y in m[1]]), changes, [m[2] for m in made], [m[3] for m in made]


# ---- files ------------------------------------------------------------------------------------------------------------------------------
CLASSES, SEASON = [1, 7, 11, 17, 22, 28], [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 0]       # limits of the wind rose in knots; December to February is season 0
STORMS = ["large-scale", "thunderstorm", "tropical cyclone"]


def write(s, p, y, changes, roses, clocks):
    """Parquet files in datasets/station-wind/data, and one small file for each airport that the page reads."""
    from common import DATA
    out, web = HOME / "data", DATA / "stations"
    out.mkdir(parents=True, exist_ok=True)
    web.mkdir(parents=True, exist_ok=True)
    full = y[y["complete"]]
    good = p[~p["doubtful"]].assign(year=lambda d: d["date"].dt.year)
    good = good[good.set_index(["icao", "year"]).index.isin(full.set_index(["icao", "year"]).index)]
    top = good.sort_values("adjusted_kt", kind="stable").groupby(["icao", "year"]).tail(1)
    share = top.pivot_table(index="icao", columns="storm", values="year", aggfunc="count").reindex(columns=STORMS).fillna(0)
    thunder = full.assign(t=full[["thunder_days_reports", "thunder_days_daily"]].max(1)).groupby("icao")["t"].median()
    s = s.assign(complete_years=s["icao"].map(full.groupby("icao").size()).fillna(0).astype(int), thunder_days_per_year=s["icao"].map(thunder), median_yearly_gust_kt=s["icao"].map(top.groupby("icao")["adjusted_kt"].median()), strongest_gust_kt=s["icao"].map(top.groupby("icao")["adjusted_kt"].max()),
                 **{f"yearly_maxima_{k.replace(' ', '_').replace('-', '_')}": s["icao"].map(share[k]).fillna(0).astype(int) for k in STORMS})
    rose = []
    for icao, r in zip(s["icao"], roses):
        for m, d, k in zip(*np.nonzero(r)):
            rose.append((icao, m + 1, "calm" if d == 36 else "variable" if d == 37 else str(d * 10), int(k), int(r[m, d, k])))
    tables = {"stations": s.drop(columns=["ghcn"]).rename(columns={"station": "isd_station"}), "peaks": p, "years": y, "instruments": changes, "hourly": pd.DataFrame(rose, columns=["icao", "month", "direction", "speed_kt", "hours"])}
    for name, t in tables.items():
        t = t.copy()
        for c in t:
            if str(t[c].dtype).startswith("datetime64"):
                t[c] = t[c].astype("datetime64[ms]")
        t.to_parquet(out / f"{name}.parquet", index=False, compression="snappy", row_group_size=100000)
        print(f"{name:12s} {len(t):8d} rows {len(t.columns):3d} columns {(out / f'{name}.parquet').stat().st_size / 1e6:6.2f} MB")
    start, groups, yrs, chg = pd.Timestamp("1997-01-01"), dict(list(p.groupby("icao"))), dict(list(y.groupby("icao"))), dict(list(changes.groupby("icao")))
    index = []
    for q, r, c in zip(s.to_dict("records"), roses, clocks):
        g, v = groups[q["icao"]].sort_values("time_local_standard", kind="stable"), yrs[q["icao"]]
        t = ((g["time_local_standard"] - start) // pd.Timedelta(hours=1)).to_numpy()
        table = np.zeros((4, 36, len(CLASSES)), int)
        for m in range(12):
            for k, (a, b) in enumerate(zip(CLASSES, [*CLASSES[1:], 80])):
                table[SEASON[m], :, k] += r[m, :36, a:b].sum(1)
        speeds = r.sum((0, 1))
        with np.errstate(invalid="ignore"):
            mean = np.round(np.roll(c[0] / c[1], int(q["utc_offset_standard_h"]), axis=1) * 10)             # from UTC to standard time
        one = {"icao": q["icao"], "name": q["name"].title(), "state": q["state"], "lat": round(q["lat"], 4), "lon": round(q["lon"], 4), "elevation": q["elevation_m"] if q["elevation_m"] == q["elevation_m"] else None, "zone": int(q["utc_offset_standard_h"]),
               "years": v.loc[v["complete"], "year"].tolist(), "thunder": v[["thunder_days_reports", "thunder_days_daily"]].max(axis=1).tolist(),
               "t": np.diff(t, prepend=0).tolist(), "kt": (g["speed_kt"] * 10).round().astype(int).tolist(), "adj": (g["adjusted_kt"] * 10).round().astype(int).tolist(), "deg": [-1 if d != d else int(d) // 10 % 36 for d in g["direction_deg"]], "storm": "".join(str(STORMS.index(k)) for k in g["storm"]),
               "doubt": np.flatnonzero(g["doubtful"]).tolist(), "names": {int(k): n for k, n in enumerate(g["cyclone"]) if n}, "change": [[None if d.year < 1950 else d.strftime("%Y-%m"), round(a, 3), f] for d, a, f in zip(pd.to_datetime(chg[q["icao"]]["from"]), chg[q["icao"]]["gust_ratio"], chg[q["icao"]]["factor"])] if q["icao"] in chg else [],
               "rose": table.reshape(4, -1).tolist(), "calm": [int(sum(r[m, 36].sum() for m in range(12) if SEASON[m] == k)) for k in range(4)], "variable": [int(sum(r[m, 37].sum() for m in range(12) if SEASON[m] == k)) for k in range(4)], "speeds": speeds[:int(np.max(np.nonzero(speeds)[0], initial=0)) + 1].tolist(), "clock": np.nan_to_num(mean).astype(int).tolist()}
        (web / f"{q['icao']}.json").write_text(json.dumps(one, separators=(",", ":"), ensure_ascii=False, allow_nan=False), encoding="utf-8")
        index.append([q["icao"], q["name"].title(), q["state"], one["lat"], one["lon"], q["complete_years"], *(None if x != x else round(float(x), 1) for x in (q["median_yearly_gust_kt"], q["strongest_gust_kt"], q["thunder_days_per_year"])), *(q[f"yearly_maxima_{k}"] for k in ("large_scale", "thunderstorm", "tropical_cyclone"))])
    # what the instruments did to the record: yearly means over the airports that have nearly all years
    long = full.groupby("icao").size()
    some = good[good["icao"].isin(long[long >= 27].index)]
    means = some.groupby(["icao", "year"])[["speed_kt", "adjusted_kt", "wind2_kt"]].max().groupby("year").mean().round(2)
    ratio = some[some["storm"].eq("large-scale") & some["speed_kt"].between(30, 50) & some["wind2_kt"].gt(12)].assign(r=lambda d: d["speed_kt"] / d["wind2_kt"]).groupby("year")["r"].mean().round(4)
    when = pd.to_datetime(changes["from"]).dt.year
    step = 100 * (changes["gust_ratio"] / changes.groupby("icao")["gust_ratio"].shift() - 1)
    (web / "index.json").write_text(json.dumps({"version": VERSION, "first": YEARS[0], "last": YEARS[-1], "storms": STORMS, "classes": CLASSES, "columns": ["icao", "name", "state", "lat", "lon", "complete years", "median yearly gust, kt", "strongest gust, kt", "thunder days per year", "yearly maxima: large-scale", "thunderstorm", "tropical cyclone"], "stations": index,
                                                "record": {"highest_reported": float(p["speed_kt"].max()), "airports": int((long >= 27).sum()), "years": means.index.tolist(), "reported": means["speed_kt"].tolist(), "adjusted": means["adjusted_kt"].tolist(), "two_minute": means["wind2_kt"].tolist(), "ratio": ratio.tolist(), "changes": [int((when == q).sum()) for q in means.index], "steps": [round(float(step[when.between(a, b)].median()), 1) for a, b in ((2004, 2010), (2017, 2024))]}}, separators=(",", ":"), ensure_ascii=False, allow_nan=False), encoding="utf-8")
    size = [f.stat().st_size for f in web.glob("*.json")]
    print(len(size), "files for the page,", round(sum(size) / 1e6, 1), "MB, the largest", round(max(size) / 1e3), "KB;", "doubtful from 50 kt:", round(float(p.loc[p["speed_kt"] >= 50, "doubtful"].mean()), 3))


def manifest():
    """Where everything came from. The originals are 113 GB and were not kept; the hash is that of the extracts, in the order of their names."""
    import hashlib
    from datetime import datetime, timezone
    from science import provenance

    def extracts(folder, pattern):
        found, h, size = sorted(folder.rglob(pattern)), hashlib.sha256(), 0
        for p in found:
            b = p.read_bytes()
            size += len(b)
            h.update(p.name.encode() + hashlib.sha256(b).digest())
        last = datetime.fromtimestamp(max(p.stat().st_mtime for p in found), timezone.utc)
        return {"extracts": len(found), "bytes": size, "sha256_of_all": h.hexdigest(), "retrieved_until_utc": last.strftime("%Y-%m-%dT%H:%M:%SZ")}
    free = {"publisher": "NOAA National Centers for Environmental Information", "license": "Public domain (U.S. Government work)", "terms": "https://www.ncei.noaa.gov/access"}
    own = [{"key": "global_hourly", "name": "Integrated Surface Database, coded reports of airports (Global Hourly)", **free, "url": FILE, "cite": "https://www.ncei.noaa.gov/products/land-based-station/integrated-surface-database", **extracts(KEPT, "*.npz")},
           {"key": "ghcn_daily", "name": "Global Historical Climatology Network Daily: WSF5, WDF5, WSF2, AWND, WT03", **free, "url": BUCKET + "parquet/by_year/", "cite": "https://www.ncei.noaa.gov/products/land-based-station/global-historical-climatology-network-daily", **extracts(RAW / "ghcnd", "*.parquet")},
           {"key": "one_minute", "name": "Automated Surface Observing System, one-minute data, page 1 (data set 6405)", **free, "url": "https://www.ncei.noaa.gov/data/automated-surface-observing-system-one-minute-pg1/access/", "cite": "https://www.ncei.noaa.gov/data/automated-surface-observing-system-one-minute-pg1/doc/", **extracts(RAW / "gust_shape", "*.npz")},
           {"key": "stations", "name": "Station history of the Integrated Surface Database", **free, "url": LIST, "cite": LIST, **extracts(RAW / "isd", "isd-history.csv")}]
    return own + provenance.manifest(["ibtracs", "storm_events", "counties"])


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else "make"
    if what == "read":
        jobs = [(s, y) for y in YEARS for s in stations()["station"]]
        todo = [j for j in jobs if not (KEPT / str(j[1]) / f"{j[0]}.npz").exists()]
        print(len(jobs), "files,", len(todo), "to read", flush=True)
        done = size = 0
        with ProcessPoolExecutor(32) as pool:
            for n in pool.map(careful, todo, chunksize=4):
                done, size = done + 1, size + n
                if done % 1000 == 0:
                    print(done, f"{size / 1e9:.0f} GB", flush=True)
    else:
        write(*make())
