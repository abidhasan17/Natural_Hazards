"""
How good were the AI forecasts of the last 18 months? ECMWF's AI ensemble (AIFS ENS) at American towns, against what fell.

    python pipeline/forecast_past.py collect     # one run a week since July 2025, about 60 GB read, 100 MB kept in raw/aifs
    python pipeline/forecast_past.py cold        # days with snow in NOAA's model, for the depth its snow reaches
    python pipeline/forecast_past.py learn       # writes forecast_learned.npz, which forecast.py corrects with, and data/forecast-skill.json: the record shown on the page
    python pipeline/forecast_past.py masks       # the land each map shows
    python pipeline/forecast_past.py towns       # the usual chance of rain and snow in each month, for the grading; after gusts.py collect

  forecast   51 members, rain and snow of each day from 12 to 12 UTC, days 1 to 10 (Google's copy of ECMWF's open data, CC BY 4.0)
  rain       radar and gauges, NOAA MRMS MultiSensor QPE, 1 km, 24 hours to 12 UTC
  snow       National Snowfall Analysis of NOAA's National Water Center, 4 km, 24 hours to 12 UTC

The day runs from 12 to 12 UTC because snow depth and storm reports are counted that way in the United States.
"""
import gzip
import io
import json
import sys
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from datetime import datetime, timedelta

import eccodes as ec
import numpy as np

from common import DATA, RAW, write_json
from forecast import DAYS, LEARNED, MEMBERS, PART, AREAS, FINE, chance, decode, depth, features, get, grid, parts

RUNS = [datetime(2025, 7, 10) + timedelta(days=7 * k) for k in range(76)]
OUT = RAW / "aifs"


def towns(apart=0.35):
    """Towns of the 48 states, the larger first, none closer than about 35 km to another."""
    rows = []
    for line in open(RAW / "atlas" / "cities1000.txt", encoding="utf-8"):
        c = line.rstrip("\n").split("\t")
        if c[8] == "US" and c[10] not in ("AK", "HI") and int(c[14] or 0) >= 1000 and c[7] != "PPLX":
            rows.append((int(c[14]), c[1], c[10], float(c[4]), float(c[5])))
    rows.sort(reverse=True)
    kept, cell = [], {}
    for r in rows:
        i, j = int(r[3] / apart), int(r[4] / apart)
        near = [q for a in (-1, 0, 1) for b in (-1, 0, 1) for q in cell.get((i + a, j + b), [])]
        if all(np.hypot(r[3] - q[3], (r[4] - q[4]) * 0.78) >= apart for q in near):
            kept.append(r)
            cell.setdefault((i, j), []).append(r)
    return kept


TOWNS = towns()
LAT, LON = np.array([t[3] for t in TOWNS]), np.array([t[4] for t in TOWNS])


def nearest(lat, lon):
    """Position in a global field of 0.25 degrees that begins at 90 N, 180 E."""
    return np.round((90 - lat) * 4).astype(int) * 1440 + np.round((lon + 180) * 4).astype(int) % 1440


def one_run(run):
    path = OUT / f"run_{run:%Y%m%d}.npz"
    if path.exists():
        return
    at, sums = nearest(LAT, LON), {k: np.full((MEMBERS, DAYS + 1, len(TOWNS)), np.nan, "f4") for k in ("tp", "sf")}
    with ThreadPoolExecutor(6) as pool:
        jobs = [(n, *q) for n, qs in enumerate(pool.map(lambda n: parts(run, 12 + 24 * n, ("tp", "sf")), range(DAYS + 1))) for q in qs]

        def read(job):
            n, var, m, url, a, b = job
            sums[var][m, n] = decode(get(url, headers={"Range": f"bytes={a}-{b}"}))[at]
        list(pool.map(read, jobs))
    day = {k: np.maximum(0, np.diff(v, axis=1)) for k, v in sums.items()}
    np.savez_compressed(path, water=day["tp"].astype("f2"), snow=day["sf"].astype("f2"))
    print(path.stem, int(np.isnan(day["tp"]).sum()), "missing", flush=True)


def fell(day):
    """Rain and melted snow in mm and snowfall in inches at the towns, in the 24 hours to 12 UTC of a day."""
    path = OUT / f"fell_{day:%Y%m%d}.npz"
    if path.exists():
        return
    water = snow = np.full(len(TOWNS), np.nan, "f4")
    try:
        h = ec.codes_new_from_message(gzip.decompress(get(f"https://noaa-mrms-pds.s3.amazonaws.com/CONUS/MultiSensor_QPE_24H_Pass2_00.00/{day:%Y%m%d}/MRMS_MultiSensor_QPE_24H_Pass2_00.00_{day:%Y%m%d}-120000.grib2.gz")))
        v = ec.codes_get_values(h).reshape(ec.codes_get(h, "Nj"), ec.codes_get(h, "Ni"))
        n, w = ec.codes_get(h, "latitudeOfFirstGridPointInDegrees"), ec.codes_get(h, "longitudeOfFirstGridPointInDegrees") - 360
        ec.codes_release(h)
        water = v[np.round((n - LAT) * 100).astype(int), np.round((LON - w) * 100).astype(int)].astype("f4")
        water[water < 0] = np.nan
    except FileNotFoundError:
        print("  no radar rain", day, flush=True)
    try:
        import rasterio
        with rasterio.open(io.BytesIO(get(f"https://www.nohrsc.noaa.gov/snowfall_v2/data/{day:%Y%m}/sfav2_CONUS_24h_{day:%Y%m%d}12.tif"))) as f:
            v, t = f.read(1), f.transform
        snow = v[((LAT - t.f) / t.e).astype(int), ((LON - t.c) / t.a).astype(int)].astype("f4")
        snow[snow < 0] = np.nan
    except FileNotFoundError:
        print("  no snow analysis", day, flush=True)
    np.savez_compressed(path, water=water, snow=snow)


def collect():
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "towns.json").write_text(json.dumps(TOWNS))
    days = sorted({run + timedelta(days=n + 1) for run in RUNS for n in range(DAYS)})     # a run begins at 0 UTC: its first whole day ends at 12 UTC of the next date
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(fell, [d for d in days if d < datetime.now() - timedelta(hours=16)]))
    print("rain and snow done", flush=True)
    with ProcessPoolExecutor(4) as pool:
        list(pool.map(one_run, RUNS))


# ---- snow in NOAA's model ------------------------------------------------------------------------------------
HRRR = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com/"
COLD = [d for d in (datetime(2024, 1, 2) + timedelta(days=5 * k) for k in range(165)) if d.month in (11, 12, 1, 2, 3)]


def cold_day(day):
    """Water that fell as rain, as freezing rain and as neither in one day of the HRRR, its first forecast hours, at the towns, in mm."""
    from forecast import B, CX, CY, blocks, lambert
    path = OUT / f"cold_{day:%Y%m%d}.npz"
    if path.exists():
        return
    x, y = lambert(LAT, LON)
    x, y = np.clip(np.round((x - 1.5) / B).astype(int), 0, CX - 1), np.clip(np.round((y - 1.5) / B).astype(int), 0, CY - 1)
    want = {"water": ("APCP", "0-1 hour acc"), "rain": ("CRAIN", "1 hour fcst"), "glaze": ("CFRZR", "1 hour fcst")}

    def hour(k):
        run = day + timedelta(hours=12) - timedelta(hours=24 - k)            # the snow is measured at 12 UTC
        name = f"{HRRR}hrrr.{run:%Y%m%d}/conus/hrrr.t{run:%H}z.wrfsfcf01.grib2"
        lines, out = [q.split(":") for q in get(name + ".idx").decode().strip().splitlines()], {}
        for key, (var, when) in want.items():
            i = next(i for i, q in enumerate(lines) if q[3] == var and q[4] == "surface" and when in q[5])
            out[key] = decode(get(name, headers={"Range": f"bytes={lines[i][1]}-{int(lines[i + 1][1]) - 1}"}))
        wet, rain, glaze = out["water"], out["rain"] > 0.5, out["glaze"] > 0.5
        return [blocks(np.where(q, wet, 0), "mean")[y, x] for q in (rain & ~glaze, glaze, ~rain & ~glaze)]
    try:
        with ThreadPoolExecutor(4) as pool:
            v = np.array(list(pool.map(hour, range(24)))).sum(axis=0)
    except (FileNotFoundError, StopIteration) as e:
        print("  left out", day, e, flush=True)
        return
    np.savez_compressed(path, rain=v[0].astype("f4"), glaze=v[1].astype("f4"), snow=v[2].astype("f4"))
    print(path.stem, flush=True)


def cold():
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(fell, COLD))
    with ProcessPoolExecutor(4) as pool:
        list(pool.map(cold_day, COLD))


# ---- learning ------------------------------------------------------------------------------------------------
EVENTS = {"rain": [0.1, 1], "snow": [1]}                            # inches in a day


def hats(f):
    """Weights of the levels of PART at f: the value between two levels is shared by them."""
    at = np.interp(f, PART, np.arange(len(PART)))
    i = np.minimum(at.astype(int), len(PART) - 2)
    out = np.zeros((*np.shape(f), len(PART)), "f4")
    np.put_along_axis(out, i[..., None], (1 - (at - i))[..., None], -1)
    np.put_along_axis(out, i[..., None] + 1, (at - i)[..., None], -1)
    return out


def curve(part, snow, fell_):
    """Inches measured for an inch of the model's snow water, for each level of PART: sum by sum, so that the mean comes out right."""
    h = hats(np.clip(part, 0, 1))
    return np.maximum.accumulate((h * fell_[:, None]).sum(axis=0) / (h * snow[:, None] / 25.4).sum(axis=0))


def load_runs():
    """Forecasts of all runs and what fell on those days. water, snow: [run, member, day, town] in mm; fell: [run, day, town] in mm and inches."""
    W, S, FW, FS, kept = [], [], [], [], []
    for run in RUNS:
        z = np.load(OUT / f"run_{run:%Y%m%d}.npz")
        days = [OUT / f"fell_{run + timedelta(days=n + 1):%Y%m%d}.npz" for n in range(DAYS)]
        o = [np.load(q) if q.exists() else None for q in days]
        none = np.full(len(TOWNS), np.nan, "f4")
        W.append(z["water"]), S.append(z["snow"]), kept.append(run)
        FW.append([q["water"] if q is not None else none for q in o]), FS.append([q["snow"] if q is not None else none for q in o])
    return np.stack(W), np.stack(S), np.array(FW), np.array(FS), kept


def usual(hit, days):
    """The usual chance at each town in the season: the days of the archive within a month of the date, without the week around it, smoothed over neighbors."""
    names = sorted(set(days.ravel()))
    table = np.full((len(names), hit.shape[-1]), np.nan, "f4")
    for d, h in zip(days.ravel(), hit.reshape(-1, hit.shape[-1])):
        table[names.index(d)] = h
    t = np.array([(d - datetime(2025, 1, 1)).days for d in names])
    near = np.exp(-(111.2 * np.hypot(LAT[:, None] - LAT, (LON[:, None] - LON) * 0.78) / 120) ** 2)
    out = {}
    for i, d in enumerate(names):
        season = np.abs((t - t[i] + 182) % 365 - 182) <= 30
        q = np.nan_to_num(np.nanmean(table[season & (np.abs(t - t[i]) > 7)], axis=0), nan=0.0)
        out[d] = near @ q / near.sum(axis=1)
    return np.array([[out[d] for d in row] for row in days])


def learn():
    from scipy.optimize import minimize, nnls
    W, S, FW, FS, runs = load_runs()
    days = np.array([[r + timedelta(days=n + 1) for n in range(DAYS)] for r in runs])
    fold = np.arange(len(runs)) // 8 % 5                                         # eight weeks in a row stay together: neighbors share their weather

    # 1. how deep the model's snow lies
    f, q, o = [], [], []
    for r in range(len(runs)):
        w, c, fell_ = W[r, :, :3].astype("f4").mean(axis=0), S[r, :, :3].astype("f4").mean(axis=0), FS[r, :3]
        ok = np.isfinite(fell_) & (c > 0.3)
        f.append(c[ok] / w[ok]), q.append(c[ok]), o.append(fell_[ok])
    k = curve(*map(np.concatenate, (f, q, o)))
    cold_ = [(np.load(OUT / f"cold_{d:%Y%m%d}.npz"), np.load(OUT / f"fell_{d:%Y%m%d}.npz")["snow"]) for d in COLD if (OUT / f"cold_{d:%Y%m%d}.npz").exists()]
    c, w, o = (np.concatenate(v) for v in zip(*[(z["snow"], z["rain"] + z["glaze"] + z["snow"], m) for z, m in cold_]))
    ok = np.isfinite(o) & (c > 0.3)
    k_cast = curve(c[ok] / w[ok], c[ok], o[ok])
    print("inches of snow for an inch of snow water, by its part in all water:", PART, "ECMWF", k.round(1), "NOAA", k_cast.round(1))

    # 2. the chances, corrected, each tested on weeks it has not seen
    out, learned = {"events": {}}, {"k_aifs": k, "k_cast": k_cast}
    d = np.broadcast_to(np.arange(DAYS)[None, :, None], FW.shape)
    for kind, events in EVENTS.items():
        X = np.stack([W[r].astype("f4") / 25.4 if kind == "rain" else depth(W[r].astype("f4"), S[r].astype("f4"), k) for r in range(len(runs))])
        mean, fell_ = X.mean(axis=1), FW / 25.4 if kind == "rain" else FS
        for limit in events:
            share, y, ok = (X >= limit).mean(axis=1), fell_ >= limit, np.isfinite(fell_)
            F = features(share, mean, d).astype("f4")

            def fit(use):
                x, t = F[use], y[use].astype("f4")
                f = lambda b: (lambda z: (np.mean(np.logaddexp(0, z) - t * z) + 1e-4 * b @ b, x.T @ (1 / (1 + np.exp(-z)) - t) / len(t) + 2e-4 * b))(x @ b.astype("f4"))
                return minimize(lambda b: tuple(np.asarray(v, float) for v in f(b)), np.r_[0, 0, 0, 1, np.zeros(5)], jac=True, method="L-BFGS-B", options={"maxiter": 120}).x
            P = np.zeros(F.shape[:-1], "f4")
            for n in range(5):
                test = fold == n
                b = fit(ok & ~test[:, None, None])
                P[test] = 1 / (1 + np.exp(-(F[test] @ b)))
            ref = usual(np.where(ok, y, np.nan), days)
            brier = lambda p, n: float(np.mean((p[:, n][ok[:, n]] - y[:, n][ok[:, n]]) ** 2))
            edges = np.array([0, 0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95, 1.001])
            tab = []
            for group in ((0, 1, 2), (3, 4, 5), (6, 7, 8, 9)):
                p, o = P[:, group][ok[:, group]], y[:, group][ok[:, group]]
                i = np.digitize(p, edges) - 1
                tab.append([[round(float(p[i == j].mean()), 3), round(float(o[i == j].mean()), 3), int((i == j).sum())] for j in range(11) if (i == j).sum() >= 50])
            skill = [round(1 - brier(P, n) / brier(ref, n), 3) for n in range(DAYS)]
            raw = [round(1 - brier(share, n) / brier(ref, n), 3) for n in range(DAYS)]
            learned[f"{kind}{limit:g}"] = fit(ok)
            out["events"][f"{kind}{limit:g}"] = {"skill": skill, "raw": raw, "usual": round(float(y[ok].mean()), 4), "table": tab}
            print(f"{kind} {limit} inch: usual {y[ok].mean():.3f}; skill by day {skill}; before the correction {raw}")
            for name, t in zip(("days 1 to 3", "days 4 to 6", "days 7 to 10"), tab):
                print("   ", name, "said -> came:", "  ".join(f"{100 * a:.0f}->{100 * b:.0f} ({n})" for a, b, n in t))
    out.update(runs=len(runs), first=f"{runs[0]:%Y-%m-%d}", last=f"{runs[-1]:%Y-%m-%d}", towns=len(TOWNS), cases=int(np.isfinite(FW).sum()))
    keep(learned, {"fall": out})


def keep(learned, skill):
    """Add to the two files the forecast and its page use: the learned numbers, and how good they are."""
    old = dict(np.load(LEARNED)) if LEARNED.exists() else {}
    np.savez_compressed(LEARNED, **{**old, **{k: np.asarray(v, "f4") for k, v in learned.items()}})
    path = DATA / "forecast-skill.json"
    write_json(path, {**(json.loads(path.read_text()) if path.exists() else {}), **skill})


def towns_and_places():
    """What the grading needs: the towns, the usual chance there in each month, and the places where severe wind is counted."""
    from gusts import DAYS as WIND_DAYS, km, land
    days = sorted(OUT.glob("fell_*.npz"))
    when = np.array([datetime.strptime(f.stem[5:], "%Y%m%d") - timedelta(days=1) for f in days])                   # the day has the name of the date it begins on
    fell_ = [np.load(f) for f in days]
    near = np.exp(-(111.2 * np.hypot(LAT[:, None] - LAT, (LON[:, None] - LON) * 0.78) / 120) ** 2)
    out = {"town_lat": LAT, "town_lon": LON}
    for name, key, limit in (("rain", "water", 2.54), ("snow", "snow", 1.0)):
        v = np.stack([np.where(np.isfinite(f[key]), f[key] >= limit, np.nan) for f in fell_])
        table = []
        for m in range(12):
            use = np.array([abs((d - datetime(d.year, m + 1, 15)).days + 182) % 365 - 182 for d in when])
            table.append(near @ np.nan_to_num(np.nanmean(v[np.abs(use) <= 30], axis=0)) / near.sum(axis=1))
        out["usual_" + name] = np.round(np.array(table) * 250)
        print(name, "usual chance by month", np.round(np.mean(table, axis=1), 3))
    la, lo = land()
    stations = {k: v[:2] for d in WIND_DAYS[::15] for k, v in json.loads((RAW / "gusts" / f"{d:%Y%m%d}.json").read_text()).items() if not k.startswith("C")}
    s = np.array(list(stations.values()))
    out.update(place_lat=la, place_lon=lo, place_watched=(km(la, lo, s[:, 0], s[:, 1]) <= 40.2).sum(axis=1))
    old = dict(np.load(LEARNED))
    np.savez_compressed(LEARNED, **{**old, **{k: np.asarray(v, "f4") for k, v in out.items()}})


def masks():
    """Where there is a forecast: the United States and 40 km around it, also beyond the border. Towns at the border need the
    values on both sides of it; the page cuts the colors of its maps at the border itself."""
    import shapely
    from geography import atlas, polygons
    land = shapely.union_all([shapely.Polygon(r[0]).buffer(0) for n, r in polygons(atlas("us-atlas", "states-10m"), "states")])
    shown = shapely.buffer(land, 0.4)
    out = {}
    for name, g in {"fine": grid(*FINE), **{a: grid(*b, 0.25) for a, b in AREAS.items()}}.items():
        out["mask_" + name] = shapely.contains_xy(shown, g[1].ravel(), g[0].ravel()).reshape(g[0].shape)
        print(name, g[0].shape, out["mask_" + name].mean().round(2))
    old = dict(np.load(LEARNED)) if LEARNED.exists() else {}
    np.savez_compressed(LEARNED, **{**old, **out})


if __name__ == "__main__":
    {"collect": collect, "cold": cold, "learn": learn, "masks": masks, "towns": towns_and_places}[sys.argv[1]]()
