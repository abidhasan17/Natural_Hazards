"""
Put whole tornadoes back together.

NOAA Storm Events has one row per county. The Storm Prediction Center (SPC) list has one row per
tornado, better coordinates before 2007, and no text. link() joins the two:

  1. A row that says the same as an SPC line (minute, place, length, rating) is that tornado.
  2. The other rows are chained where one county's piece ends and the next begins.
  3. Chains are matched to SPC tornadoes on start, time, length, width, rating, deaths, injuries.
  4. Loose rows go to the tornado whose line they lie on, if its length still has room for them.

Years the SPC list does not cover yet use the chains alone.
"""
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd

ZONE = {"C": -6, "E": -5, "M": -7, "P": -8, "H": -10, "G": 0, "U": -6}
KM = 111.2
# Storm Events numbers the territories in its own way; back to the usual FIPS codes.
TERRITORY = {99: 72, 96: 78, 98: 66, 97: 60}


def utc_offset(zone):
    """'CST-6', 'CST', 'EDT', 'AST-4', 'AKST-9' -> hours from UTC."""
    if "-" in zone:
        return -int(zone.split("-")[1])
    if zone.startswith("AK"):
        return -9
    if zone.startswith("AS"):
        return -4
    return ZONE.get(zone[:1], -6) + (zone[1:2] == "D")


def tidy_rows(path):
    """Storm Events rows with numbers as numbers and times in UTC."""
    d = pd.read_parquet(path)
    num = {"year": "YEAR", "sf": "STATE_FIPS", "cf": "CZ_FIPS", "la": "BEGIN_LAT", "lo": "BEGIN_LON", "lb": "END_LAT", "lp": "END_LON",
           "len": "TOR_LENGTH", "wid": "TOR_WIDTH", "dead": "DEATHS_DIRECT", "hurt": "INJURIES_DIRECT"}
    for new, old in num.items():
        d[new] = pd.to_numeric(d[old], errors="coerce")
    d["sf"] = d["sf"].replace(TERRITORY)
    d["r"] = pd.to_numeric(d["TOR_F_SCALE"].str[-1:], errors="coerce")
    shift = pd.to_timedelta(d["CZ_TIMEZONE"].str.strip().map(utc_offset), unit="h")
    for new, old in (("b", "BEGIN_DATE_TIME"), ("e", "END_DATE_TIME")):
        t = pd.to_datetime(d[old], format="%d-%b-%y %H:%M:%S")
        t = t.where(t.dt.year <= d["year"] + 1, t - pd.DateOffset(years=100))      # two-digit years
        d[new] = t - shift
    odd = (d["e"] < d["b"]) | (d["e"] - d["b"] > pd.Timedelta(hours=6))
    d.loc[odd, "e"] = d.loc[odd, "b"]
    # Some positions have a wrong sign or a slip of a digit that puts them outside the country.
    for a, b in (("la", "lo"), ("lb", "lp")):
        off = ~(d[a].between(15, 72) & d[b].between(-180, -60))
        d.loc[off, [a, b]] = np.nan
    return d


def minutes(t):
    return t.to_numpy().astype("datetime64[s]").astype("f8") / 60


def km(a1, o1, a2, o2):
    return KM * np.hypot(a1 - a2, (o1 - o2) * np.cos(np.radians((a1 + a2) / 2)))


def chain(g):
    """Number the chains in one year's rows. Returns an array of chain numbers."""
    n = len(g)
    la, lo, lb, lp, r, L = (g[c].to_numpy() for c in ("la", "lo", "lb", "lp", "r", "len"))
    b, e = minutes(g["b"]), minutes(g["e"])
    county = (g["STATE_FIPS"] + "-" + g["CZ_FIPS"]).to_numpy()
    timed = g["year"].iloc[0] >= 1996                          # end times are real from here on
    links = []
    for i in range(n):
        if np.isnan(lb[i]):
            continue
        gap = km(lb[i], lp[i], la, lo)
        if timed:
            wait = np.abs(b - e[i])
            # Storm Events cuts a tornado only at county lines, so two rows of one county are two tornadoes.
            ok = (county != county[i]) & (((gap <= 1.0) & (wait <= 12)) | ((gap <= 7) & (wait <= 1) & (b > b[i])))
        else:
            wait = b - b[i]
            ok = (gap <= 2.6) & (wait >= 0) & (wait <= 35 + L[i] * 1.609 / 0.6) & ((r == r[i]) | np.isnan(r) | np.isnan(r[i]))
            wait = np.abs(wait - L[i] * 1.609 / 0.9) / 4
        ok[i] = False
        links += [(gap[j] + wait[j] / 6, i, j) for j in np.where(ok)[0]]
    after, before = {}, {}
    for _, i, j in sorted(links):
        k = j
        while k in after and k != i:
            k = after[k]
        if i not in after and j not in before and k != i:      # one follower each, no circles
            after[i], before[j] = j, i
    name = np.full(n, -1)
    for i in range(n):
        if i not in before:
            k = i
            while k is not None:
                name[k] = i
                k = after.get(k)
    return name


def soft(x, scale, most):
    return np.minimum(np.abs(x) / scale, most)


def twins(g, q):
    """Rows and SPC lines that say the same, one to one. Returns the line of every row, or -1."""
    gb, sb, own = minutes(g["b"]), minutes(q["b"]), np.full(len(g), -1)
    la, lo, length, r, sf, cf = (g[k].to_numpy("f8") for k in ("la", "lo", "len", "r", "sf", "cf"))
    hits = []
    for i, t in enumerate(q.itertuples()):
        k = np.where((np.abs(gb - sb[i]) <= 2) & (sf == t.stf) & (cf == t.f1) & (np.abs(length - t.len) <= 0.02 + 0.01 * t.len) & ((r == t.mag) | (np.isnan(r) & (t.mag < 0))))[0]
        hits += [(i, j) for j in k if km(la[j], lo[j], t.slat, t.slon) < 1]
    lines, rows = [i for i, _ in hits], [j for _, j in hits]
    for i, j in hits:
        if lines.count(i) == 1 and rows.count(j) == 1:
            own[j] = i
    return own


def match(g, q):
    """Owner (row number in q) of every Storm Events row of one year, or -1."""
    same, name = twins(g, q), np.arange(len(g))
    free = np.where(same < 0)[0]
    name[free] = free[chain(g.iloc[free].reset_index(drop=True))]      # a twin is a chain of its own
    g = g.assign(c=name)
    f = g.sort_values(["c", "b"]).groupby("c").agg(b=("b", "first"), la=("la", "first"), lo=("lo", "first"), len=("len", "sum"), wid=("wid", "max"),
                                                    r=("r", "max"), dead=("dead", "sum"), hurt=("hurt", "sum"), sf=("sf", "first"), cf=("cf", "first"))
    cb, sb = minutes(f["b"]), minutes(q["b"])
    place = {c: k for k, c in enumerate(f.index)}
    owner = {place[name[j]]: same[j] for j in np.where(same >= 0)[0]}
    used, room = set(owner.values()), q["len"].to_numpy(copy=True)
    for j, i in owner.items():
        room[i] -= f["len"].iloc[j]
    pairs = []
    la, lo, length, wid, rate, dead, hurt, sf, cf = (f[k].to_numpy("f8") for k in ("la", "lo", "len", "wid", "r", "dead", "hurt", "sf", "cf"))
    for i, t in enumerate(q.itertuples()):
        k = np.where(np.abs(cb - sb[i]) <= 1500)[0]             # candidates: chains within a day
        dt = cb[k] - sb[i]
        near = np.nan_to_num(km(la[k], lo[k], t.slat, t.slon), nan=30)
        county = (sf[k] == t.stf) & np.isin(cf[k], [t.f1, t.f2, t.f3, t.f4]) if t.ns == 1 else np.zeros(len(k), bool)
        ok = (np.abs(dt) <= 75) & ((near <= 25) | county) | county
        fail = (rate[k] != t.mag) & ~np.isnan(rate[k]) & (t.mag >= 0)
        cost = soft(near, 2, 6) + soft(dt, 6, 9) + soft(length[k] - t.len, 0.3 + 0.08 * t.len, 5) + soft(wid[k] - t.wid, 15 + 0.15 * t.wid, 3) \
            + 3 * fail + soft(dead[k] - t.fat, 1, 4) + soft(hurt[k] - t.inj, 1 + 0.2 * t.inj, 3) + 1.0 * ~county
        pairs += [(cost[j], i, k[j]) for j in np.where(ok & (cost < 17))[0]]
    for _, i, j in sorted(pairs):
        if j not in owner and i not in used:
            owner[j] = i
            used.add(i)
            room[i] -= f["len"].iloc[j]
    # Loose pieces: on the line, or touching what the tornado already has, and short enough to fit.
    ends = {i: [(t.slat, t.slon), (t.elat, t.elon)] for i, t in enumerate(q.itertuples())}
    for j, i in owner.items():
        rows = g[g["c"] == f.index[j]]
        ends[i] += list(zip(rows["la"], rows["lo"])) + list(zip(rows["lb"], rows["lp"]))
    last = g.sort_values("b").groupby("c").last().to_dict("index")
    pieces, lines, long = f.to_dict("records"), q.to_dict("records"), q["len"].to_numpy()
    for reach in (3, 9, 30):
        for j in range(len(f)):
            if j in owner:
                continue
            p, z, best = pieces[j], last[f.index[j]], (1e9, None)
            for i in np.where((cb[j] - sb >= -15) & (cb[j] - sb <= 60 + long * 3))[0]:
                t = lines[i]
                if room[i] < p["len"] * 0.7 - 1.5 or (p["r"] > t["mag"] and t["mag"] >= 0):
                    continue
                if np.isnan(p["la"]):
                    gap = 5 if t["ns"] == 1 and p["sf"] == t["stf"] and p["cf"] in (t["f1"], t["f2"], t["f3"], t["f4"]) else 99
                else:
                    gap = min(km(p["la"], p["lo"], a, o) for a, o in ends[i] if a == a)
                    gap = min([gap] + [km(z["lb"], z["lp"], a, o) for a, o in ends[i][:1] if z["lb"] == z["lb"]])
                    gap = min(gap, off_line(p["la"], p["lo"], t))
                cost = gap + abs(cb[j] - sb[i]) / 40
                if gap <= reach and cost < best[0]:
                    best = (cost, i)
            if best[1] is not None:
                owner[j] = best[1]
                room[best[1]] -= p["len"]
    return np.array([owner.get(place[c], -1) for c in g["c"]])


def off_line(lat, lon, t):
    """km from a point to the straight line of an SPC tornado."""
    c = np.cos(np.radians(t["slat"]))
    ax, ay, dx, dy = t["slon"] * c, t["slat"], (t["elon"] - t["slon"]) * c, t["elat"] - t["slat"]
    n = dx * dx + dy * dy
    f = np.clip(((lon * c - ax) * dx + (lat - ay) * dy) / n, 0, 1) if n > 0 else 0.0
    return KM * np.hypot(lon * c - ax - f * dx, lat - ay - f * dy)


def _year(job):
    g, q = job
    return match(g, q) if q is not None else chain(g)


def link(rows, spc):
    """
    rows: tidy_rows(); spc: SPC list with columns yr om b mag inj fat slat slon elat elon len wid stf ns f1..f4.
    Adds 'om' (SPC number, -1 when the row matches none) and, for years after the SPC list, 'chain'.
    """
    years = sorted(rows["year"].unique())
    last = spc["yr"].max()
    jobs = [(rows[rows["year"] == y].reset_index(), spc[spc["yr"] == y].reset_index(drop=True) if y <= last else None) for y in years]
    with ProcessPoolExecutor() as pool:
        out = list(pool.map(_year, jobs, chunksize=1))
    rows = rows.assign(om=-1, chain=-1)
    for (g, q), a in zip(jobs, out):
        if q is None:
            rows.loc[g["index"], "chain"] = g["index"].to_numpy()[a]
        else:
            rows.loc[g["index"], "om"] = np.where(a >= 0, q["om"].to_numpy()[a], -1)
    return rows
