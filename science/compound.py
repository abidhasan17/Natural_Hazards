"""
Hazards that come together: every county and day since 1996 with the hazards that were reported there -> datasets/compound/, data/compound/

    python science/compound.py          # a minute or two; needs science/zones.py and science/station_wind.py first

One row is a county and a day (local standard time) with at least one of twelve hazards in Storm Events. Hazards that are reported by
forecast zone are given to the counties of the zone. From this table the page and this script answer one question: how often does B come
within some days of A in the same county, and how often in the same county at the same time of other years? The second number is what
chance and season alone would give. Their ratio is an association, not a cause.
"""
import json
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

sys.path[:0] = [str(Path(__file__).resolve().parent.parent), str(Path(__file__).resolve().parent.parent / "pipeline")]
from common import DATA, ROOT                                                              # noqa: E402
from science.provenance import DATASETS, files                                             # noqa: E402

VERSION, KEYS = "0.9.0", ["storm_events", "counties", "ibtracs"]
HOME, WEB, FIRST, LAST, DAY0 = DATASETS / "compound", DATA / "compound", 1996, 2025, pd.Timestamp("1996-01-01")
# name, event types of Storm Events; the place in this list is the bit
HAZARDS = [("tornado", ["Tornado"]), ("thunderstorm wind", ["Thunderstorm Wind"]), ("large hail", ["Hail"]), ("flash flood", ["Flash Flood"]), ("flood", ["Flood"]), ("high wind", ["High Wind", "Strong Wind"]), ("tropical cyclone", ["Hurricane", "Hurricane (Typhoon)", "Tropical Storm"]),
           ("coastal flood", ["Storm Surge/Tide", "Coastal Flood"]), ("ice storm", ["Ice Storm"]), ("snow storm", ["Heavy Snow", "Blizzard", "Winter Storm", "Lake-Effect Snow"]), ("wildfire", ["Wildfire"]), ("heat", ["Heat", "Excessive Heat"])]
NAMES, BIT = [h[0] for h in HAZARDS], {t: k for k, (_, types) in enumerate(HAZARDS) for t in types}
LONGEST = 15                                                          # days; longer entries are cut there
STATE = {1: "AL", 2: "AK", 4: "AZ", 5: "AR", 6: "CA", 8: "CO", 9: "CT", 10: "DE", 11: "DC", 12: "FL", 13: "GA", 15: "HI", 16: "ID", 17: "IL", 18: "IN", 19: "IA", 20: "KS", 21: "KY", 22: "LA", 23: "ME", 24: "MD", 25: "MA", 26: "MI", 27: "MN", 28: "MS", 29: "MO", 30: "MT", 31: "NE", 32: "NV", 33: "NH", 34: "NJ", 35: "NM", 36: "NY", 37: "NC", 38: "ND", 39: "OH", 40: "OK", 41: "OR", 42: "PA", 44: "RI", 45: "SC", 46: "SD", 47: "TN", 48: "TX", 49: "UT", 50: "VT", 51: "VA", 53: "WA", 54: "WV", 55: "WI", 56: "WY", 99: "PR", 72: "PR", 78: "VI"}


def rows_of(path):
    d = pd.read_csv(path, compression="gzip", dtype=str, keep_default_na=False, low_memory=False, usecols=["EVENT_TYPE", "STATE_FIPS", "CZ_TYPE", "CZ_FIPS", "CZ_NAME", "BEGIN_DATE_TIME", "END_DATE_TIME", "MAGNITUDE", "DEATHS_DIRECT", "TOR_F_SCALE", "EVENT_ID"])
    d["EVENT_TYPE"] = d["EVENT_TYPE"].str.strip()
    d = d[d["EVENT_TYPE"].isin(list(BIT) + ["Drought"])]
    size = pd.to_numeric(d["MAGNITUDE"], errors="coerce")
    return d[~(d["EVENT_TYPE"].eq("Hail") & ~size.ge(1))]             # hail of an inch and more, the limit for severe hail since 2010


def read():
    """All reports with their counties. Returns one row for each county of a report, and what could not be placed."""
    F = [p for p in files("storm_events") if FIRST <= int(re.search(r"_d(\d{4})", p.name)[1]) <= LAST]
    with ProcessPoolExecutor(4) as pool:
        d = pd.concat(pool.map(rows_of, F), ignore_index=True)
    d["state"], d["code"] = pd.to_numeric(d["STATE_FIPS"], errors="coerce").fillna(0).astype(int), pd.to_numeric(d["CZ_FIPS"], errors="coerce").fillna(0).astype(int)
    d.loc[d["state"].eq(99), "state"] = 72                            # Puerto Rico has 99 in Storm Events
    for c, t in (("b", "BEGIN_DATE_TIME"), ("e", "END_DATE_TIME")):
        d[c] = pd.to_datetime(d[t], format="%d-%b-%y %H:%M:%S").dt.normalize()
    places = json.loads((ROOT / "datasets" / "tables" / "places.json").read_text())["counties"]
    known = {r[0] for r in places}
    z = pd.read_csv(ROOT / "science" / "zone_counties.csv")
    of_zone = z.groupby("zone")["county_fips"].apply(list).to_dict()
    plain = lambda s: re.sub(r"[^a-z]+", " ", s.lower()).strip()
    names = {}
    for f, county, *_ in places:
        names.setdefault(f // 1000, []).append((re.sub(r" (county|parish|city and borough|borough|census area|municipality|municipio|city)$", "", plain(county)), f))

    def by_name(state, name):
        n = f" {plain(name)} "
        return [f for k, f in names.get(state, []) if k and f" {k} " in n]
    place, how = {}, {}
    for key in d[["CZ_TYPE", "state", "code", "CZ_NAME"]].drop_duplicates().itertuples(index=False):
        kind, state, code, name = key
        if kind == "C" and state * 1000 + code in known:
            place[key], how[key] = [state * 1000 + code], "county"
        elif kind == "Z" and (found := of_zone.get(f"{STATE.get(state, '??')}Z{code:03d}")):
            place[key], how[key] = [f for f in found if f in known], "zone of today"
        else:
            found = by_name(state, name)
            place[key], how[key] = found, "name" if found else "not placed"
    keys = list(zip(d["CZ_TYPE"], d["state"], d["code"], d["CZ_NAME"]))
    d["how"], d["fips"] = [how[k] for k in keys], [place[k] for k in keys]
    print(len(d), "reports; placed by:", (100 * d["how"].value_counts(normalize=True)).round(1).to_dict())
    return d


def county_days(d):
    """One row for each county and day."""
    q = d[~d["EVENT_TYPE"].eq("Drought") & d["fips"].map(len).gt(0)].copy()
    q["n"] = ((q["e"] - q["b"]).dt.days.clip(0, LONGEST - 1) + 1).astype(int)
    q["bit"] = np.left_shift(1, q["EVENT_TYPE"].map(BIT).to_numpy())
    q["dead"] = pd.to_numeric(q["DEATHS_DIRECT"], errors="coerce").fillna(0).astype(int)
    q["day"] = (q["b"] - DAY0).dt.days
    wide = q[["fips", "day", "n", "bit", "dead"]].explode("fips")
    wide["first"] = ~wide.index.duplicated()                          # deaths count once, in the first county and on the first day
    rep = wide.iloc[np.repeat(np.arange(len(wide)), wide["n"])]
    step = np.concatenate([np.arange(n) for n in wide["n"]])
    t = pd.DataFrame({"fips": rep["fips"].to_numpy(np.int32), "day": rep["day"].to_numpy(np.int32) + step, "bit": rep["bit"].to_numpy(np.int32), "dead": np.where(rep["first"].to_numpy() & (step == 0), rep["dead"], 0)})
    t = t[t["day"].between(0, (pd.Timestamp(f"{LAST}-12-31") - DAY0).days)].sort_values(["fips", "day"], kind="stable")
    f, a = t["fips"].to_numpy(), t["day"].to_numpy()
    at = np.r_[0, np.flatnonzero((np.diff(f) != 0) | (np.diff(a) != 0)) + 1]
    return pd.DataFrame({"fips": f[at], "day": a[at], "hazards": np.bitwise_or.reduceat(t["bit"].to_numpy(), at), "deaths": np.add.reduceat(t["dead"].to_numpy(), at)})


# ---- together more often than by chance? ------------------------------------------------------------------------------------------------
CALENDAR = pd.date_range(DAY0, f"{LAST}-12-31")
DAYS, YEARS = len(CALENDAR), LAST - FIRST + 1
YEAR = CALENDAR.year.to_numpy() - FIRST
_plain = CALENDAR[(CALENDAR.month != 2) | (CALENDAR.day != 29)]
SPOT = np.array([(c - DAY0).days for c in _plain]).reshape(YEARS, 365)                       # day number of each calendar day in each year
OF_YEAR = np.empty(DAYS, int)                                          # calendar day of each day, 29 February counted as the 28th
OF_YEAR[SPOT.ravel()] = np.tile(np.arange(365), YEARS)
_leap = np.flatnonzero((CALENDAR.month == 2) & (CALENDAR.day == 29))
OF_YEAR[_leap] = OF_YEAR[_leap - 1]


def within(h, first, last):
    """h: places x days, true where something happened. Is there anything from `first` to `last` days after each day?"""
    c = np.zeros((h.shape[0], h.shape[1] + 1), np.int32)
    np.cumsum(h, axis=1, out=c[:, 1:])
    d = np.arange(h.shape[1])
    return c[:, np.clip(d + last + 1, 0, DAYS)] > c[:, np.clip(d + first, 0, DAYS)]


def draws(rounds=2000, seed=1):
    """Whole years drawn again, with the generator of Park and Miller (1988), as on the page."""
    x, out = seed, np.empty(rounds * YEARS, int)
    for k in range(len(out)):
        x = 16807 * x % 2147483647
        out[k] = int(x / 2147483647 * YEARS)
    return out.reshape(rounds, YEARS)


DRAWN = draws()


def together(place, day, w, whole=None):
    """
    For cases at (place, day): how many had B near in time (w), and how many would have by the same place and calendar day in the other years.
    whole: places x years, which years count (stations have gaps). Returns n, observed, expected, their ratio and its 95% interval.
    """
    y, c = YEAR[day], OF_YEAR[day]
    at = w[place[:, None], SPOT.T[c]].astype(float)                    # cases x years
    use = np.ones_like(at, bool) if whole is None else whole[place]
    use[np.arange(len(day)), y] = False
    k = use.sum(1)
    ok = k >= 5
    seen, usual = w[place, day][ok].astype(float), ((at * use).sum(1)[ok] / k[ok])
    o, e = (np.bincount(y[ok], weights=v, minlength=YEARS) for v in (seen, usual))
    a, b = o[DRAWN].sum(1), e[DRAWN].sum(1)
    r = np.sort(a[b > 0] / b[b > 0])
    return {"n": int(ok.sum()), "seen": int(seen.sum()), "usual": round(float(usual.sum()), 1), "ratio": round(float(o.sum() / e.sum()), 2) if e.sum() else None, "lo": round(float(np.quantile(r, 0.025)), 2) if len(r) else None, "hi": round(float(np.quantile(r, 0.975)), 2) if len(r) else None}


def cyclones(t, places):
    """Each tropical cyclone with the counties that had wind, water from the sky, water from the sea and tornadoes within 500 km and two days of it."""
    import tornado_link as L
    from common import RAW
    d = pd.read_csv(RAW / "ibtracs.ALL.v04r01.csv", skiprows=[1], usecols=["SID", "NAME", "SEASON", "ISO_TIME", "LAT", "LON", "TRACK_TYPE", "USA_WIND", "BASIN"], low_memory=False, keep_default_na=False)
    d["at"] = pd.to_datetime(d["ISO_TIME"])
    d = d[(d["at"] >= DAY0) & (d["at"] < f"{LAST + 1}-01-01") & ~d["TRACK_TYPE"].str.startswith("spur") & d["BASIN"].isin(["NA", "EP"])].copy()
    for c in ("LAT", "LON", "USA_WIND"):
        d[c] = pd.to_numeric(d[c], errors="coerce")
    la, lo, fips = places["lat"].to_numpy(), places["lon"].to_numpy(), places["fips"].to_numpy()
    h = t.set_index(["fips", "day"])["hazards"]
    out = []
    for sid, g in d.groupby("SID"):
        if not ((g["LAT"].between(15, 50)) & g["LON"].between(-165, -60)).any() or not (g["USA_WIND"] >= 34).any():
            continue
        near = np.array([L.km(a, o, la, lo) <= 500 for a, o in zip(g["LAT"], g["LON"])])
        day = ((g["at"] - pd.Timedelta(hours=6)).dt.normalize() - DAY0).dt.days.to_numpy()
        pairs = {(int(fips[j]), int(day[i] + k)) for i, j in zip(*np.nonzero(near)) for k in (0, 1, 2)}
        if not pairs:
            continue
        m = h.reindex(pd.MultiIndex.from_tuples(sorted(pairs))).fillna(0).astype(int)
        m = m.groupby(level=0).agg(lambda v: np.bitwise_or.reduce(v.to_numpy()))
        b = {n: (m.to_numpy() >> k & 1).astype(bool) for k, n in enumerate(NAMES)}
        named, rain, sea, whirl = b["tropical cyclone"], b["flash flood"] | b["flood"], b["coastal flood"], b["tornado"]
        if not (named | sea).any():
            continue                                                   # nowhere reported as a cyclone: then flood and tornado had other reasons
        out.append({"sid": sid, "name": g["NAME"].iloc[0].title(), "year": int(g["SEASON"].iloc[0]), "wind": int(named.sum()), "rain": int(rain.sum()), "sea": int(sea.sum()), "tornado": int(whirl.sum()), "wind_and_rain": int((named & rain).sum()), "sea_and_rain": int((sea & rain).sum()), "three": int(((named.astype(int) + rain + sea + whirl) >= 3).sum())})
    return sorted(out, key=lambda r: (-r["three"], -r["wind_and_rain"]))


def gusts():
    """Days with a believable gust of 30, 40 and 50 knots at each airport, and which years are complete."""
    import tornado_link                                                # noqa: F401
    home = DATASETS / "station-wind" / "data"
    s, p, y = (pd.read_parquet(home / f"{n}.parquet") for n in ("stations", "peaks", "years"))
    at = {c: k for k, c in enumerate(s["icao"])}
    p = p[~p["doubtful"]]
    i, d = p["icao"].map(at).to_numpy(), (p["date"] - DAY0).dt.days.to_numpy()
    top = np.zeros((len(s), DAYS), np.float32)
    ok = (d >= 0) & (d < DAYS)
    top[i[ok], d[ok]] = p["speed_kt"].to_numpy()[ok]
    whole = np.zeros((len(s), YEARS), bool)
    g = y[y["complete"] & y["year"].between(FIRST, LAST)]
    whole[g["icao"].map(at), g["year"] - FIRST] = True
    return s, top, whole


def with_gusts(lat, lon, day, s, top, whole, last, km=60):
    """Cases with an airport within km: strongest gust from that day to `last` days later, against the same airport and days of other years."""
    import tornado_link as L
    la, lo = s["lat"].to_numpy(), s["lon"].to_numpy()
    d = np.array([L.km(a, o, la, lo) for a, o in zip(lat, lon)])
    near, ok = d.argmin(1), d.min(1) <= km
    ok &= (day >= 0) & (day + last < DAYS) & whole[near, YEAR[np.clip(day, 0, DAYS - 1)]]
    near, day = near[ok], day[ok]
    out = {"cases": int(ok.sum()), "km": km, "days": last, "gusts": []}
    for kt in (30, 40, 50):
        out["gusts"].append({"kt": kt, **together(near, day, within(top >= kt, 0, last), whole)})
    return out


def waves():
    """Earthquakes of magnitude 6 and more with at most 70 km depth since 1973: how many are in the list of tsunamis?"""
    import tornado_link as L
    q, w = (pd.read_parquet(DATASETS / "tables" / f"{n}.parquet") for n in ("earthquakes", "tsunamis"))
    q = q[q["time_utc"].dt.year.between(1973, LAST) & q["magnitude"].ge(6) & q["depth_km"].le(70)]
    w = w[w["cause"].str.contains("earthquake") & w["lat"].notna() & w["time_precision"].eq("minute")].sort_values("time_utc")
    tw = w["time_utc"].to_numpy("datetime64[m]").astype(np.int64)
    hit, high = [], []
    for r in q.itertuples():
        t = np.datetime64(r.time_utc, "m").astype(np.int64)
        k = np.flatnonzero(np.abs(tw - t) <= 30)
        k = k[L.km(r.lat, r.lon, w["lat"].to_numpy()[k], w["lon"].to_numpy()[k]) <= 300] if len(k) else k
        hit.append(len(k) > 0)
        high.append(float(np.nanmax(np.r_[w["height_m"].to_numpy(float)[k], 0])) if len(k) else 0.0)
    q = q.assign(hit=hit, high=high)
    edges = [6, 6.5, 7, 7.5, 8, 10]
    return {"edges": edges, "rows": [[int(len(g)), int(g["hit"].sum()), int((g["high"] >= 1).sum())] for a, b in zip(edges, edges[1:]) for g in [q[q["magnitude"].ge(a) & q["magnitude"].lt(b)]]], "km": 300, "minutes": 30, "depth_km": 70, "first": 1973}


def make():
    d = read()
    t = county_days(d)
    places = pd.DataFrame(json.loads((ROOT / "datasets" / "tables" / "places.json").read_text())["counties"], columns=["fips", "county", "state", "km2", "lat", "lon"])
    (HOME / "data").mkdir(parents=True, exist_ok=True)
    WEB.mkdir(parents=True, exist_ok=True)
    t.assign(fips=t["fips"].astype(np.int32), day=t["day"].astype(np.int32), hazards=t["hazards"].astype(np.int32), deaths=t["deaths"].astype(np.int16)).to_parquet(HOME / "data" / "county_days.parquet", index=False, compression="snappy", row_group_size=250000)
    codes = np.sort(t["fips"].unique())
    c, day, bits = np.searchsorted(codes, t["fips"].to_numpy()), t["day"].to_numpy(), t["hazards"].to_numpy()
    print(len(t), "county-days in", len(codes), "counties,", round((HOME / "data" / "county_days.parquet").stat().st_size / 1e6, 1), "MB")
    page = {"version": VERSION, "first": FIRST, "last": LAST, "hazards": NAMES, "counties": len(codes), "n": [int((bits >> k & 1).sum()) for k in range(len(NAMES))], "placed": (100 * d["how"].value_counts(normalize=True)).round(1).to_dict(), "window": [-1, 1], "pairs": []}
    for b in range(len(NAMES)):
        h = np.zeros((len(codes), DAYS), bool)
        on = (bits >> b & 1).astype(bool)
        h[c[on], day[on]] = True
        w = within(h, *page["window"])
        for a in range(len(NAMES)):
            if a != b:
                k = (bits >> a & 1).astype(bool)
                page["pairs"].append([a, b, *together(c[k], day[k], w).values()])
    page["storms"] = cyclones(t, places)
    s, top, whole = gusts()
    where = places.set_index("fips")
    ice = (bits >> NAMES.index("ice storm") & 1).astype(bool)
    ice_day = np.zeros((len(codes), DAYS + 1), bool)
    ice_day[c[ice], day[ice]] = True
    begins = ice & ~ice_day[c, np.maximum(day - 1, 0)]                 # the first day of each spell
    f = t.loc[begins, "fips"].to_numpy()
    page["ice"] = with_gusts(where.loc[f, "lat"].to_numpy(), where.loc[f, "lon"].to_numpy(), day[begins], s, top, whole, 3)
    fires = pd.read_parquet(DATASETS / "tables" / "us-wildfires.parquet")
    fires = fires[fires["time_precision"].isin(["day", "minute"]) & fires["lat"].notna()]
    page["fire"] = []
    for low, high in ((1000, 5000), (5000, 50000), (50000, 1e9)):
        g = fires[fires["acres"].ge(low) & fires["acres"].lt(high)]
        page["fire"].append({"acres": [low, None if high > 1e8 else high], **with_gusts(g["lat"].to_numpy(), g["lon"].to_numpy(), (g["time_local"].dt.normalize() - DAY0).dt.days.to_numpy(), s, top, whole, 2)})
    page["waves"] = waves()
    page["rows"], page["bytes"] = len(t), (HOME / "data" / "county_days.parquet").stat().st_size
    (WEB / "summary.json").write_text(json.dumps(page, separators=(",", ":"), ensure_ascii=False, allow_nan=False), encoding="utf-8")
    return d, t, page


if __name__ == "__main__":
    make()
