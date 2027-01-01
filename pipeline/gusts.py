"""
What do a model's wind and radar echo mean for the gust at the ground, for severe wind, for a storm? Learned from the
HRRR archive, airports, the radar and the wind reports of this site.

    python pipeline/gusts.py collect     # fields of the HRRR and airports on every sixth day from 2024-01 to 2026-08, 1 GB kept in raw/gusts
    python pipeline/gusts.py coarse      # the wind of ECMWF's AIFS on the days since July 2025
    python pipeline/gusts.py radar       # what the radar saw, on every second of these days
    python pipeline/gusts.py learn       # writes forecast_learned.npz, used by forecast.py, and data/forecast-skill.json, shown on the page

HRRR-Cast copies the sustained wind and the radar echo of the HRRR model well, but its gust field runs 16 kt too
high at airports. So the gust is learned here from what both models share: wind at 10 m, radar echo and updraft
helicity. The model fields are one hour old at most, so they are close to what really happened.
"""
import csv
import io
import json
import sys
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from datetime import datetime, timedelta

import numpy as np

from forecast import B, CX, CY, DISK, STEP, blocks, decode, get, lambert

from common import DATA, RAW

HRRR = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com/"
WANT = {"wind": ("WIND", "10 m above ground", "0-1 hour max"), "echo": ("REFC", "entire atmosphere", "1 hour"), "cape": ("CAPE", "surface", "1 hour"), "spin": ("MXUPHL", "5000-2000 m above ground", "0-1 hour max")}
DAYS = [datetime(2024, 1, 1) + timedelta(days=k) for k in range(0, 974, 6)]
KT = 0.514444


def hour(t):
    """The fields of one hour, from the run that began with it."""
    run = t - timedelta(hours=1)
    name = f"{HRRR}hrrr.{run:%Y%m%d}/conus/hrrr.t{run:%H}z.wrfsfcf01.grib2"
    lines = [q.split(":") for q in get(name + ".idx").decode().strip().splitlines()]
    out = {}
    for k, (var, level, when) in WANT.items():
        i = next(i for i, q in enumerate(lines) if q[3] == var and q[4] == level and when in q[5])
        out[k] = decode(get(name, headers={"Range": f"bytes={lines[i][1]}-{int(lines[i + 1][1]) - 1}"}))
    return out


def airports(a, b):
    """{station: (lat, lon, [(minute, gust in kt)])} between two times, from the Iowa Environmental Mesonet."""
    q = "&".join(f"data={v}" for v in ("gust", "peak_wind_gust", "sknt")) + f"&sts={a:%Y-%m-%dT%H:%MZ}&ets={b:%Y-%m-%dT%H:%MZ}&tz=Etc/UTC&format=onlycomma&latlon=yes&missing=empty&trace=0.0001&report_type=3&report_type=4"
    out = {}
    for r in csv.DictReader(io.StringIO(get("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?" + q).decode(errors="replace"))):
        try:
            la, lo = float(r["lat"]), float(r["lon"])
        except (TypeError, ValueError):
            continue
        v = [float(r[k]) for k in ("gust", "peak_wind_gust", "sknt") if r.get(k)]
        if 24 < la < 50 and -125.5 < lo < -66 and v and max(v) < 150:
            out.setdefault(r["station"], (la, lo, []))[2].append(((datetime.strptime(r["valid"], "%Y-%m-%d %H:%M") - a).total_seconds() / 60, max(v)))
    return out


def day(d):
    path = RAW / "gusts" / f"{d:%Y%m%d}.npz"
    if path.exists():
        return
    n = 24 // STEP
    f = {k: np.zeros((n, CY, CX), "f4") for k in ("mean", "top", "echo", "cape", "spin")}
    try:
        with ThreadPoolExecutor(4) as pool:
            for h, v in zip(range(24), pool.map(lambda h: hour(d + timedelta(hours=h + 1)), range(24))):
                i = h // STEP
                for key, name, how in (("mean", "wind", "mean"), ("top", "wind", "max"), ("echo", "echo", "max"), ("cape", "cape", "mean"), ("spin", "spin", "max")):
                    f[key][i] = np.maximum(f[key][i], blocks(v[name], how))
    except FileNotFoundError as e:
        print("  not in the archive:", e, flush=True)
        return
    np.savez_compressed(path, **{k: v.astype("f2") for k, v in f.items()})
    print(path.stem, flush=True)


def collect():
    (RAW / "gusts").mkdir(parents=True, exist_ok=True)
    for d in DAYS:                                              # one request after the other: the Mesonet is a service of a university
        path = RAW / "gusts" / f"{d:%Y%m%d}.json"
        if not path.exists():
            path.write_text(json.dumps(airports(d, d + timedelta(days=1))))
    print("airports done", flush=True)
    with ProcessPoolExecutor(4) as pool:
        list(pool.map(day, DAYS))


# ---- the same for ECMWF's model: wind four times a day, 28 km -------------------------------------------------
def coarse_day(job):
    """Strongest 10 m wind of a day, 0 to 24 UTC, at the airports: 20 members of the run `ahead` days before."""
    from forecast import parts
    from forecast_past import nearest
    d, ahead = job
    run, path = d - timedelta(days=ahead), RAW / "gusts" / f"aifs_{d:%Y%m%d}_{ahead}.npz"
    if path.exists() or run < datetime(2025, 7, 3):
        return
    S = [(la, lo) for la, lo, _ in json.loads((RAW / "gusts" / f"{d:%Y%m%d}.json").read_text()).values()]
    at, wind = nearest(np.array([s[0] for s in S]), np.array([s[1] for s in S])), np.zeros((21, 4, 2, len(S)), "f4")
    with ThreadPoolExecutor(6) as pool:
        try:
            jobs = [(n, *q) for n, qs in enumerate(pool.map(lambda n: parts(run, 24 * ahead + 6 * n + 6, ("10u", "10v")), range(4))) for q in qs if q[1] <= 20]
        except FileNotFoundError as e:
            print("  no run", run, e, flush=True)
            return

        def read(job):
            n, var, m, url, a, b = job
            wind[m, n, var == "10v"] = decode(get(url, headers={"Range": f"bytes={a}-{b}"}))[at]
        list(pool.map(read, jobs))
    np.savez_compressed(path, wind=np.hypot(wind[:, :, 0], wind[:, :, 1]).max(axis=1).astype("f2"))
    print(path.stem, flush=True)


def coarse():
    late = [d for d in DAYS if d >= datetime(2025, 7, 15)]
    with ProcessPoolExecutor(4) as pool:
        list(pool.map(coarse_day, [(d, 0) for d in late] + [(d, k) for d in late[::3] for k in (2, 4, 6, 8)]))


# ---- what the radar saw ----------------------------------------------------------------------------------------
MRMS = "https://noaa-mrms-pds.s3.amazonaws.com/"
CELL = 10                                                       # a storm: 40 dBZ or more over 10 points of 1 km in a box of a tenth of a degree


def echoes(key):
    """Points of 40 dBZ or more in each box of a tenth of a degree, 20 to 55 N, 130 to 60 W."""
    import gzip
    import eccodes as ec
    h = ec.codes_new_from_message(gzip.decompress(get(MRMS + key)))
    v = ec.codes_get_values(h).reshape(ec.codes_get(h, "Nj"), ec.codes_get(h, "Ni"))
    ec.codes_release(h)
    return (v >= 40).reshape(350, 10, 700, 10).sum(axis=(1, 3)).astype("i2")


def radar(start, every=30, pool=None):
    """Most points at one time in each of the eight steps of three hours after `start`, from a picture every half hour."""
    import re
    keys = {}
    for d in {start.date(), (start + timedelta(hours=24)).date()}:
        for k in re.findall(r"<Key>([^<]+)</Key>", get(f"{MRMS}?list-type=2&max-keys=1000&prefix=CONUS/MergedReflectivityQCComposite_00.50/{d:%Y%m%d}/").decode()):
            keys[datetime.strptime(re.search(r"\d{8}-\d{6}", k)[0], "%Y%m%d-%H%M%S")] = k
    use, last = [], None
    for t in sorted(keys):
        if start <= t < start + timedelta(hours=24) and (last is None or t - last >= timedelta(minutes=every - 1)):
            use.append(t)
            last = t
    out = np.zeros((8, 350, 700), "i2")
    for t, v in zip(use, (pool.map if pool else map)(echoes, [keys[t] for t in use])):
        i = int((t - start).total_seconds() // 10800)
        out[i] = np.maximum(out[i], v)
    return out, len(use)


def radar_day(d):
    path = RAW / "gusts" / f"radar_{d:%Y%m%d}.npz"
    if not path.exists() and (RAW / "gusts" / f"{d:%Y%m%d}.npz").exists():
        v, n = radar(d)
        np.savez_compressed(path, v=v, n=n)
        print(path.stem, n, flush=True)


def watch():
    with ProcessPoolExecutor(4) as pool:
        list(pool.map(radar_day, DAYS[::2]))


# ---- learning ------------------------------------------------------------------------------------------------
KINDS = ["mean", "echo", "spin"]                                # wind at 10 m, mean of the block, kt; radar echo, dBZ; rotation of the updraft, m2/s2
LEVELS = [[0, 5, 10, 15, 20, 25, 30, 35, 40, 50], [0, 20, 30, 35, 40, 45, 50, 55, 60], [0, 5, 15, 30, 50, 75, 110]]
WIDE = [0, 4, 8, 12, 16, 20, 24, 28, 32, 38, 46]                # wind of ECMWF's model, kt
TAU = [0.1, 0.3, 0.5, 0.7, 0.9]
# Mountain tops and passes, where 50 kt is an ordinary day, and a sensor in Ohio that jumps to 99 kt.
LEFT_OUT = {"MWN", "0CO", "MYP", "C99", "CCU", "EDJ"}


def reports():
    """Damaging thunderstorm wind in NOAA Storm Events since 2024, damage or a gust of 50 kt or more: time in UTC, latitude, longitude."""
    import pandas as pd
    d = pd.read_parquet(RAW / "events_wind.parquet", columns=["EVENT_TYPE", "BEGIN_DATE_TIME", "CZ_TIMEZONE", "BEGIN_LAT", "BEGIN_LON", "YEAR"])
    d = d[(d["YEAR"].astype(int) >= 2024) & (d["EVENT_TYPE"].str.strip() == "Thunderstorm Wind")]
    late = -d["CZ_TIMEZONE"].str.extract(r"(-?\d+)$")[0].astype(float)
    return pd.DataFrame({"t": pd.to_datetime(d["BEGIN_DATE_TIME"], format="%d-%b-%y %H:%M:%S") + pd.to_timedelta(late, unit="h"),
                         "la": pd.to_numeric(d["BEGIN_LAT"], errors="coerce"), "lo": pd.to_numeric(d["BEGIN_LON"], errors="coerce")}).dropna()


def land(step=0.5):
    """Places half a degree apart on the land of the 48 states."""
    import shapely
    from geography import atlas, polygons
    states = shapely.union_all([shapely.Polygon(r[0]).buffer(0) for n, r in polygons(atlas("us-atlas", "states-10m"), "states") if n not in ("Alaska", "Hawaii", "Puerto Rico", "Guam", "American Samoa")])
    la, lo = np.meshgrid(np.arange(24.75, 49.6, step), np.arange(-124.75, -66.5, step), indexing="ij")
    on = shapely.contains_xy(states, lo.ravel(), la.ravel())
    return la.ravel()[on], lo.ravel()[on]


def km(la, lo, la2, lo2):
    """Distances, every first place to every second."""
    y, x = 111.195 * (la[:, None] - la2), 111.195 * (lo[:, None] - lo2) * np.cos(np.radians(la[:, None]))
    return np.hypot(x, y)


def samples():
    """
    Fields and what happened, in steps of three hours, NaN where a day or a station is missing.
    X[day, step, place, kind], severe[day, step, place]: the largest value within 25 miles; severe wind there or not
    A[day, step, station, kind], peak[day, step, station]: the value at an airport and its strongest gust, kt
    watched[place]: airports within 25 miles
    """
    from scipy.ndimage import maximum_filter
    la, lo = land()
    col, row = lambert(la, lo)
    gx, gy, R = np.round((col - 1.5) / B).astype(int), np.round((row - 1.5) / B).astype(int), reports()
    files = [json.loads((RAW / "gusts" / f"{d:%Y%m%d}.json").read_text()) for d in DAYS]
    where = {k: (a, o) for f in files for k, (a, o, _) in f.items() if k not in LEFT_OUT}
    names = {k: j for j, k in enumerate(where)}
    sla, slo = np.array([v[0] for v in where.values()]), np.array([v[1] for v in where.values()])
    sx, sy = (np.round((v - 1.5) / B).astype(int) for v in lambert(sla, slo))
    inside = (sx >= 0) & (sx < CX) & (sy >= 0) & (sy < CY)
    D, close = len(DAYS), km(la, lo, sla, slo) <= 40.2
    X, severe = np.full((D, 8, len(la), 3), np.nan, "f4"), np.zeros((D, 8, len(la)), bool)
    A, peak = np.full((D, 8, len(names), 3), np.nan, "f4"), np.full((D, 8, len(names)), np.nan, "f4")
    for k, (d, obs) in enumerate(zip(DAYS, files)):
        f = {n: v.astype("f4") for n, v in np.load(RAW / "gusts" / f"{d:%Y%m%d}.npz").items()}
        f["mean"] /= KT
        for name, (_, _, o) in obs.items():
            j = names.get(name)
            if j is None or not inside[j]:
                continue
            best, many = np.zeros(8), np.zeros(8, int)
            for m, g in o:
                best[min(7, int(m // 180))] = max(best[min(7, int(m // 180))], g)
                many[min(7, int(m // 180))] += 1
            peak[k, many >= 2, j] = best[many >= 2]
        r = R[(R["t"] >= d) & (R["t"] < d + timedelta(days=1))]
        when = ((r["t"] - d).dt.total_seconds() // 10800).to_numpy().astype(int)
        for i in range(8):
            wide = {n: maximum_filter(f[n][i], footprint=DISK) for n in KINDS}
            for c, n in enumerate(KINDS):
                X[k, i, :, c] = wide[n][gy, gx]
                A[k, i, inside, c] = f[n][i][sy[inside], sx[inside]]
            p = peak[k, i]                                        # a view: what is thrown out here is gone from the samples
            calm = np.zeros(len(p), bool)
            calm[inside] = (wide["mean"][sy[inside], sx[inside]] < 13) & (wide["echo"][sy[inside], sx[inside]] < 30)
            p[(p > 100) | ((p >= SEVERE) & calm)] = np.nan
            strong = np.flatnonzero(p >= SEVERE)
            severe[k, i] = close[:, strong].any(axis=1)
            if (when == i).any():
                severe[k, i] |= (km(la, lo, r["la"].to_numpy()[when == i], r["lo"].to_numpy()[when == i]) <= 40.2).any(axis=1)
    return X, severe, A, peak, close.sum(axis=1)


SEVERE, ADVISORY = 50, 40                                       # kt: 58 mph, the limit of a severe thunderstorm; 46 mph, a wind advisory


def nodes(levels, model):
    """A model as a table: its mean around every level, a quarter of the step to each side."""
    axes = [np.array(q, float) for q in levels]
    steps = [np.gradient(q) * 0.25 for q in axes]
    out = 0
    for move in np.ndindex(*(3,) * len(axes)):
        grid = np.meshgrid(*[np.maximum(0, q + (m - 1) * s) for q, m, s in zip(axes, move, steps)], indexing="ij")
        out = out + model(np.stack([g.ravel() for g in grid], axis=1)) / 3 ** len(axes)
    return out.reshape([len(q) for q in levels])


def learn_chance(x, y, watched=None, levels=LEVELS):
    """Chance of something, rising with every field. With `watched`: as it would be seen where four stations or more stand within 25 miles."""
    from sklearn.ensemble import HistGradientBoostingClassifier as Trees
    edges = [np.unique(np.concatenate([q[1:], np.add(q[1:], q[:-1]) / 2])) for q in levels]
    bins = [np.digitize(x[:, c], e) for c, e in enumerate(edges)] + ([np.minimum(watched, 4)] if watched is not None else [])
    size = [len(e) + 1 for e in edges] + ([5] if watched is not None else [])
    cell, n = np.ravel_multi_index(bins, size), int(np.prod(size))
    yes, no = np.bincount(cell[y], minlength=n), np.bincount(cell[~y], minlength=n)
    u = np.flatnonzero(yes + no)
    middle = np.stack([(np.bincount(b, v, s) / np.maximum(1, np.bincount(b, minlength=s)))[i] for b, v, s, i in zip(bins, [*x.T] + ([watched] if watched is not None else []), size, np.unravel_index(u, size))], axis=1)
    if watched is not None:
        middle[:, -1] = np.minimum(middle[:, -1], 4)
    m = Trees(max_iter=60, learning_rate=0.1, max_leaf_nodes=8, min_samples_leaf=5, l2_regularization=200, monotonic_cst=[1] * len(size))
    m.fit(np.concatenate([middle, middle]), np.repeat([1, 0], len(u)), sample_weight=np.concatenate([yes[u], no[u]]))
    return nodes(levels, lambda q: m.predict_proba(np.column_stack([q, np.full(len(q), 4)]) if watched is not None else q)[:, 1])


def learn_gust(x, y, levels=LEVELS, most=300_000):
    """Quantiles of the strongest gust, one table for each of TAU."""
    from sklearn.ensemble import HistGradientBoostingRegressor as Trees
    some = np.random.default_rng(2).choice(len(y), min(most, len(y)), replace=False)
    wild = np.flatnonzero(x[:, 0] > levels[0][-4])               # the strong winds are few: all of them, so that the tail is learned from data
    use = np.unique(np.concatenate([some, wild]))
    weight = np.where(np.isin(use, wild), 1, len(y) / max(1, len(some)))
    return [nodes(levels, Trees(loss="quantile", quantile=t, max_iter=120, learning_rate=0.1, max_leaf_nodes=12, min_samples_leaf=40, monotonic_cst=[1] * x.shape[1]).fit(x[use], y[use], sample_weight=weight).predict) for t in TAU]


STORM_LEVELS = [[0, 15, 25, 30, 35, 40, 45, 50, 55, 60], [0, 5, 15, 30, 50, 75]]                                            # radar echo and rotation


def near_boxes(la, lo):
    """For each place the boxes of the radar picture within 25 miles, as positions in the flat picture with one empty box at its end."""
    north, west, out = 55 - 0.05 - 0.1 * np.arange(350), -130 + 0.05 + 0.1 * np.arange(700), []
    for a, o in zip(la, lo):
        i, j = np.meshgrid(np.flatnonzero(np.abs(north - a) < 0.4), np.flatnonzero(np.abs(west - o) < 0.6), indexing="ij")
        q = np.hypot((north[i] - a) * 111.2, (west[j] - o) * 111.2 * np.cos(np.radians(a))) <= 40.2
        out.append(i[q] * 700 + j[q])
    full = np.full((len(la), max(map(len, out))), 350 * 700)
    for k, q in enumerate(out):
        full[k, :len(q)] = q
    return full


def storms_near(v, boxes):
    """Was there a storm cell within 25 miles? v: [step, row, column], most points of 40 dBZ in each box."""
    return np.concatenate([(v >= CELL).reshape(len(v), -1), np.zeros((len(v), 1), bool)], axis=1)[:, boxes].any(axis=-1)


def learn_storms(what):
    from forecast import lookup
    X, boxes = np.load(RAW / "gusts" / "samples.npz")["X"][..., 1:], near_boxes(*land())
    days = [k for k, d in enumerate(DAYS) if (RAW / "gusts" / f"radar_{d:%Y%m%d}.npz").exists() and np.isfinite(X[k, 0, 0, 0])]
    x, y = X[days], np.stack([storms_near(np.load(RAW / "gusts" / f"radar_{DAYS[k]:%Y%m%d}.npz")["v"], boxes) for k in days])
    if what == "storm24":
        x, y = np.nanmax(x, axis=1)[:, None], y.any(axis=1)[:, None]
    fold, P = np.arange(len(days)) // 2 % 5, np.zeros(y.shape, "f4")
    for n in range(5):
        P[fold == n] = lookup(learn_chance(x[fold != n].reshape(-1, 2), y[fold != n].ravel(), None, STORM_LEVELS), STORM_LEVELS, *np.moveaxis(x[fold == n], -1, 0))
    p, o = P.ravel(), y.ravel()
    skill = {"table": honest(p, o, (0, 0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95, 1.01)), "skill": round(float(1 - np.mean((p - o) ** 2) / np.mean((o.mean() - o) ** 2)), 3), "usual": round(float(o.mean()), 3), "days": len(days), "places": x.shape[2]}
    print(what, skill, flush=True)
    return {what: learn_chance(x.reshape(-1, 2), y.ravel(), None, STORM_LEVELS)}, {what: skill}


def honest(p, y, edges=(0, 0.01, 0.03, 0.07, 0.15, 0.25, 0.35, 0.45, 1.01)):
    """[said, came, cases]: what share of the cases came true for each size of the chance."""
    i = np.digitize(p, edges) - 1
    return [[round(float(p[i == j].mean()), 3), round(float(y[i == j].mean()), 3), int((i == j).sum())] for j in range(len(edges) - 1) if (i == j).sum() >= 50]


def learn(what):
    """One table after the other, each graded on days it has not seen: a fifth of the days is left out in turn."""
    from forecast import lookup
    z = np.load(RAW / "gusts" / "samples.npz")
    day = np.arange(len(DAYS))
    fold = day // 2 % 5
    if what.startswith("severe"):
        X, y, w = z["X"], z["severe"], z["watched"]
        if what == "severe24":
            X, y = np.nanmax(X, axis=1)[:, None], y.any(axis=1)[:, None]
        have, W, P = np.isfinite(X[:, 0, 0, 0]), np.broadcast_to(w, y.shape), np.zeros(y.shape, "f4")
        for n in range(5):
            a, b = have & (fold != n), have & (fold == n)
            P[b] = lookup(learn_chance(X[a].reshape(-1, 3), y[a].ravel(), W[a].ravel()), LEVELS, *np.moveaxis(X[b], -1, 0))
        p, o = P[have][..., w >= 3].ravel(), y[have][..., w >= 3].ravel()
        skill = {"table": honest(p, o), "skill": round(float(1 - np.mean((p - o) ** 2) / np.mean((o.mean() - o) ** 2)), 3), "usual": round(float(o.mean()), 4), "places": int((w >= 3).sum()), "days": int(have.sum())}
        table = learn_chance(X[have].reshape(-1, 3), y[have].ravel(), W[have].ravel())
    else:
        A, y = (z["A"], z["peak"]) if what == "gust3" else (np.nanmax(z["A"], axis=1), np.nanmax(z["peak"], axis=1))
        ok = np.isfinite(y) & np.isfinite(A[..., 0])
        f = np.broadcast_to(fold.reshape(-1, *[1] * (y.ndim - 1)), y.shape)[ok]
        x, y = A[ok], y[ok]
        Q = np.zeros((3, len(y)), "f4")
        for n in range(5):
            T = learn_gust(x[f != n], y[f != n], most=100_000)
            Q[:, f == n] = [lookup(T[k], LEVELS, *x[f == n].T) for k in (0, 2, 4)]
        skill = {"miss": round(float(np.abs(Q[1] - y).mean() * 1.150779), 1), "over": round(float((y > Q[2]).mean()), 3), "r": round(float(np.corrcoef(Q[1], y)[0, 1]), 2), "cases": len(y), "stations": int(z["peak"].shape[2])}
        table = learn_gust(x, y)
    print(what, skill, flush=True)
    return {what: table}, {what: skill}


def learn_coarse():
    from forecast import lookup
    rows = []
    for f in sorted((RAW / "gusts").glob("aifs_*.npz")):
        _, d, k = f.stem.split("_")
        obs = json.loads((RAW / "gusts" / f"{d}.json").read_text())
        p = np.array([np.nan if n in LEFT_OUT or len(o) < 12 else max(v for _, v in o) for n, (_, _, o) in obs.items()])
        p[p > 100] = np.nan
        rows.append((d, int(k), np.load(f)["wind"].astype("f4") / KT, p))
    days = sorted({r[0] for r in rows})

    def train(rs):
        pairs = [(np.broadcast_to(r[2][m], r[3].shape)[np.isfinite(r[3])], r[3][np.isfinite(r[3])]) for r in rs if r[1] == 0 for m in range(0, 21, 3)]
        return learn_gust(np.concatenate([q[0] for q in pairs])[:, None], np.concatenate([q[1] for q in pairs]), [WIDE], most=150_000)
    miss = {}
    for n in range(4):
        out = set(days[len(days) * n // 4:len(days) * (n + 1) // 4])
        T = train([r for r in rows if r[0] not in out])
        for d, k, w, p in rows:
            if d in out:
                ok = np.isfinite(p)
                q = np.sort(np.concatenate([lookup(t, [WIDE], w[:, ok]) for t in T]), axis=0)
                miss.setdefault(k + 1, []).append(np.abs(q[len(q) // 2] - p[ok]) * 1.150779)
    skill = {k: round(float(np.concatenate(v).mean()), 1) for k, v in sorted(miss.items())}
    print("gust_aifs, mph off by day", skill, flush=True)
    return {"gust_aifs": train(rows)}, {"gust_aifs": skill}


def learn_all():
    from forecast_past import keep
    jobs = ["severe3", "severe24", "gust3", "gust24", "storm3", "storm24", None]
    learned, skill = {"wind": LEVELS[0], "echo": LEVELS[1], "spin": LEVELS[2], "wide": WIDE, "storm_echo": STORM_LEVELS[0], "storm_spin": STORM_LEVELS[1]}, {}
    store = RAW / "gusts" / "samples.npz"
    if not store.exists():
        np.savez(store, **dict(zip(("X", "severe", "A", "peak", "watched"), samples())))
    with ProcessPoolExecutor(4) as pool:
        for a, b in pool.map(one_job, jobs):
            learned.update(a), skill.update(b)
    keep(learned, {"wind": skill})


def one_job(what):
    return learn_coarse() if not what else learn_storms(what) if what.startswith("storm") else learn(what)


if __name__ == "__main__":
    {"collect": collect, "coarse": coarse, "learn": learn_all, "radar": watch}[sys.argv[1]]()
