"""
The forecast for the United States, from two open AI weather models.

    python pipeline/forecast.py OUT                         # from the newest complete runs; OUT gets forecast.json and the grids
    python pipeline/forecast.py OUT --keep                  # the same, and once a day a copy in OUT/kept for the grading
    python pipeline/forecast.py OUT --now 2027-01-01T20:00  # as it would have been made at that time (NOAA keeps about 40 hours)

  1. HRRR-Cast of NOAA's Global Systems Laboratory: 18 forecasts side by side, 3 km, every hour up to
     48 hours, the mainland only. Public domain. Storms, severe wind and the first two days.
  2. AIFS ENS of ECMWF: 51 forecasts, 28 km, every six hours. Rain and snow up to ten days, and everything
     outside the mainland. CC BY 4.0. It is too coarse for thunderstorms.

What the models say is corrected with what was learned from the past (gusts.py, forecast_past.py): rain and snow
from 76 runs and what fell on 1,967 towns, gusts and severe wind from 163 days at 2,714 airports.
Both models are experiments of their makers, not official forecasts. The page says so and shows the warnings of
the National Weather Service next to them. needs: numpy scipy requests eccodes
"""
import argparse
import gzip
import json
import random
import shutil
import time
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

import eccodes as ec
import numpy as np
import requests
from scipy.ndimage import gaussian_filter, label, map_coordinates, maximum_filter

NOAA = "https://noaa-gsl-experimental-pds.s3.amazonaws.com/"
ECMWF = "https://storage.googleapis.com/ecmwf-open-data/"         # Google's copy of the open data: the one on AWS answers "slow down"
LEARNED = Path(__file__).resolve().parent / "forecast_learned.npz"
CASTS, HOURS, STEP = 18, 48, 3                         # forecasts side by side, hours ahead, hours in one step of the page
MEMBERS, DAYS = 51, 10                                 # ECMWF's ensemble, days on the page
TURNING, SPECKS = 75, 0.04                             # m2/s2 of updraft helicity for a storm that rotates; the chance of a storm that the AI gives to empty skies
NEAR = 40.2                                            # km, 25 miles: the distance in which the Storm Prediction Center counts
KT, MPH = 0.514444, 1.150779                           # m/s in a knot, mph in a knot
WANT = {"wind": ("WIND", "10 m above ground"), "echo": ("REFC", "entire atmosphere"), "water": ("APCP", "surface"), "spin": ("MXUPHL", "5000-2000 m above ground"),
        "rain": ("CRAIN", "surface"), "glaze": ("CFRZR", "surface")}
# west, east, south, north of the parts of the country on ECMWF's grid of a quarter of a degree
AREAS = {"mainland": (-125, -66.5, 24, 50), "alaska": (-180, -129, 51, 72), "hawaii": (-161, -154, 18, 23), "puerto-rico": (-68, -64, 17, 19.5)}
FINE = (-125, -66.5, 24.5, 49.5, 0.125)                # the first two days and the steps of three hours


# ---- reading -------------------------------------------------------------------------------------------------
_session = None


def get(url, **k):
    """A file or a part of one. The archives ask for patience now and then (503): wait and try again."""
    global _session
    if _session is None:
        _session = requests.Session()
        _session.headers["User-Agent"] = "natural-hazards-record/1.0 (github.com/abidhasan17/Natural_Hazards)"
        _session.mount("https://", requests.adapters.HTTPAdapter(pool_maxsize=16))
    for n in range(8):
        try:
            r = _session.get(url, timeout=60, **k)
            if r.status_code in (200, 206):
                return r.content
            if r.status_code in (403, 404):
                raise FileNotFoundError(url)
        except requests.RequestException:
            pass
        time.sleep(min(20, 0.6 * 2 ** n) * (0.5 + random.random()))
    raise RuntimeError(f"no answer: {url}")


def decode(raw):
    h = ec.codes_new_from_message(raw)
    v = ec.codes_get_values(h)
    ec.codes_release(h)
    return v


def fields(run, member, hour, want=WANT):
    """Some fields of one HRRR-Cast file, by the byte ranges its index gives: 6 MB instead of 480."""
    name = f"{NOAA}HRRRCast/{run:%Y%m%d/%H}/hrrrcast.{member}.t{run:%H}z.pgrb2.f{hour:02d}"
    lines = [q.split(":") for q in get(name + ".idx").decode().strip().splitlines()]
    out = {}
    for key, (var, level) in want.items():
        i = next((i for i, q in enumerate(lines) if q[3] == var and q[4] == level and (var != "APCP" or q[5].startswith(f"{hour - 1}-{hour} "))), None)
        if i is not None:
            end = int(lines[i + 1][1]) - 1 if i + 1 < len(lines) else ""
            out[key] = decode(get(name, headers={"Range": f"bytes={lines[i][1]}-{end}"}))
    return out


def parts(run, step, want, kinds=("cf", "pf"), model="aifs-ens"):
    """[(variable, member, address, first byte, last byte)] of one hour of ECMWF's forecast."""
    out, stream = [], "enfo" if model == "aifs-ens" else "oper"
    for kind in kinds:
        name = f"{ECMWF}{run:%Y%m%d/%H}z/{model}/0p25/{stream}/{run:%Y%m%d%H}0000-{step}h-{stream}-{kind}"
        for line in get(name + ".index").decode().splitlines():
            q = json.loads(line)
            if q["levtype"] == "sfc" and q["param"] in want:
                out.append((q["param"], int(q.get("number", 0)), name + ".grib2", q["_offset"], q["_offset"] + q["_length"] - 1))
    return out


def newest(now, last):
    """The newest run whose last files are there. last(run): addresses that must exist. Runs begin every six hours and take six or more."""
    run = now - timedelta(hours=5)
    run = run.replace(hour=run.hour - run.hour % 6, minute=0, second=0, microsecond=0)
    for _ in range(8):
        try:
            for url in last(run):
                get(url)
            return run
        except FileNotFoundError:
            run -= timedelta(hours=6)
    raise LookupError("no complete run in two days: " + last(run)[0])


cast_files = lambda run: [f"{NOAA}HRRRCast/{run:%Y%m%d/%H}/hrrrcast.{m}.t{run:%H}z.pgrb2.f{HOURS}.idx" for m in ("avg", "m00", f"m{CASTS - 1:02d}")]
aifs_files = lambda run: [f"{ECMWF}{run:%Y%m%d/%H}z/aifs-ens/0p25/enfo/{run:%Y%m%d%H}0000-270h-enfo-{k}.index" for k in ("cf", "pf")]


# ---- the grid of HRRR-Cast: Lambert, 1799 x 1059 points of 3 km, here in blocks of 4 x 4 ---------------------
NX, NY, B = 1799, 1059, 4
CX, CY, DX = NX // B, NY // B, 3.0 * B
R, LAT0, LON0 = 6371.229, np.radians(38.5), -97.5


def lambert(lat, lon):
    """Grid position (column, row) of HRRR points, from degrees."""
    n, t = np.sin(LAT0), lambda a: np.tan(np.pi / 4 + np.radians(a) / 2)
    f = np.cos(LAT0) * np.tan(np.pi / 4 + LAT0 / 2) ** n / n
    xy = lambda a, o: (R * f / t(a) ** n * np.sin(n * np.radians(o - LON0)), R * f * (t(38.5) ** -n - np.cos(n * np.radians(o - LON0)) / t(a) ** n))
    (x, y), (x0, y0) = xy(np.asarray(lat, float), np.asarray(lon, float)), xy(21.138123, 237.280472 - 360)
    return (x - x0) / 3, (y - y0) / 3


def blocks(v, how):
    """3 km to 12 km: the mean or the largest of each block."""
    v = v.reshape(NY, NX)[:CY * B, :CX * B].reshape(CY, B, CX, B)
    return v.mean(axis=(1, 3)) if how == "mean" else v.max(axis=(1, 3))


_span = int(NEAR / DX + 1)
DISK = np.hypot(*np.mgrid[-_span:_span + 1, -_span:_span + 1]) * DX <= NEAR + DX / 2
near = lambda v: maximum_filter(v, footprint=DISK)                                   # the largest value within 25 miles


def grid(w, e, s, n, d):
    """Latitudes and longitudes of a grid, the north first."""
    return np.meshgrid(np.arange(n, s - d / 2, -d), np.arange(w, e + d / 2, d), indexing="ij")


class Plane:
    """From the blocks of HRRR-Cast to places given in degrees."""

    def __init__(self, lat, lon):
        x, y = lambert(lat, lon)
        self.at = np.stack([(y - (B - 1) / 2) / B, (x - (B - 1) / 2) / B])

    def __call__(self, v):
        return map_coordinates(np.asarray(v, "f4"), self.at, order=1, mode="nearest")


# ---- what was learned -----------------------------------------------------------------------------------------
def lookup(table, levels, *values):
    """Read a learned table between its levels. table: one axis for each value."""
    at = np.stack([np.interp(np.asarray(v, "f4").ravel(), q, np.arange(len(q))) for v, q in zip(values, levels)])
    return map_coordinates(np.asarray(table, "f4"), at, order=1, mode="nearest").reshape(np.shape(values[0]))


PART = [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1]                   # snow as a part of all the water


def depth(water, snow, k):
    """Snowfall in inches from a model's water and snow in mm: the wetter the mix, the less stays on the ground."""
    return snow / 25.4 * np.interp(np.clip(snow / np.maximum(water, 1e-3), 0, 1), PART, k).astype("f4")


def features(share, mean, day):
    """What the correction of rain and snow looks at: how many members have it, how much on average, how many days ahead."""
    p = (share * MEMBERS + 0.5) / (MEMBERS + 1)
    g, h, d = np.log(p / (1 - p)), np.log(mean + 0.02), (np.clip(np.asarray(day, "f4"), 0, DAYS - 1) - 4.5) / 4.5
    one = np.ones(np.shape(g), "f4")
    return np.stack([q * r for q in (one, g, h) for r in (one, one * d, one * (d * d - 0.4))], axis=-1)


def chance(share, mean, day, b):
    return 1 / (1 + np.exp(-(features(share, mean, day) @ b)))


# ---- NOAA: two days, storms and severe wind --------------------------------------------------------------------
def swept(echo):
    """Radar echo without the specks: the AI sprinkles groups of a few points over the whole country where no storm ever comes."""
    echo = echo.reshape(NY, NX)
    group, n = label(echo >= 20)
    big = np.bincount(group.ravel(), minlength=n + 1) >= 10
    big[0] = True
    return np.where(big[group], echo, np.minimum(echo, 15))


def cast(job):
    """One of the 18 forecasts in steps of three hours: water in mm, wind in kt."""
    run, m = job
    out = {k: np.zeros((HOURS // STEP, CY, CX), "f4") for k in ("water", "snow", "echo", "spin", "wind")}
    try:
        with ThreadPoolExecutor(4) as pool:
            for hour, f in zip(range(1, HOURS + 1), pool.map(lambda h: fields(run, f"m{m:02d}", h), range(1, HOURS + 1))):
                i = (hour - 1) // STEP
                cold = (f["rain"] < 0.5) & (f["glaze"] < 0.5)                          # falls, but neither as rain nor as freezing rain
                out["water"][i] += blocks(f["water"], "mean")
                out["snow"][i] += blocks(np.where(cold, f["water"], 0), "mean")
                f["echo"] = swept(f["echo"])
                # the mean wind of a block, not its strongest point, which in the mountains is a ridge where nobody lives
                for key, how, unit in (("echo", "max", 1), ("spin", "max", 1), ("wind", "mean", KT)):
                    out[key][i] = np.maximum(out[key][i], blocks(f[key], how) / unit)
    except FileNotFoundError as e:                                                     # a hole in the archive: go on with the others
        print("  left out:", e, flush=True)
        return None
    return out


def casts(run, workers=4):
    with ProcessPoolExecutor(workers) as pool:
        found = [a for a in pool.map(cast, [(run, m) for m in range(CASTS)]) if a]
    if len(found) < 14:
        raise LookupError(f"only {len(found)} of {CASTS} forecasts of {run} are complete")
    return {k: np.stack([a[k] for a in found]) for k in found[0]}                      # cast, step, row, column


smooth = lambda p: gaussian_filter(np.asarray(p, "f4"), 1.5, mode="nearest")            # 18 forecasts are a small sample
middle = lambda v: v[len(v) // 2]
high = lambda v: v[int(0.9 * len(v))]


def storms(C, L, steps):
    """Chances and gusts over some steps: one of three hours, or those of a day."""
    day = len(steps) > 1
    wind, echo, spin = (C[k][:, steps].max(axis=1) for k in ("wind", "echo", "spin"))   # cast, row, column
    wide, levels = [np.stack([near(q) for q in v]) for v in (wind, echo, spin)], [L["wind"], L["echo"], L["spin"]]
    gusts = np.sort(np.concatenate([lookup(t, levels, wind, echo, spin) for t in L["gust24" if day else "gust3"]]), axis=0) * MPH
    return {"severe": smooth(lookup(L["severe24" if day else "severe3"], levels, *wide).mean(axis=0)), "storm": np.maximum(0, smooth(lookup(L["storm24" if day else "storm3"], [L["storm_echo"], L["storm_spin"]], *wide[1:]).mean(axis=0)) - SPECKS) / (1 - SPECKS),
            "turning": smooth((wide[2] >= TURNING).mean(axis=0)), "gust": middle(gusts), "high": high(gusts)}


# ---- ECMWF: ten days ---------------------------------------------------------------------------------------------
def places(area):
    """Positions of an area in a global field of a quarter of a degree that begins at 90 N, 180 E, and its shape."""
    lat, lon = grid(*AREAS[area], 0.25)
    return (np.round((90 - lat) * 4).astype(int) * 1440 + np.round((lon + 180) * 4).astype(int) % 1440).ravel(), lat.shape


def aifs(run, windows, L):
    """{area: {layer: [day, row, column]}}. windows: first and last hour of each day, counted from the start of the run."""
    at = {a: places(a) for a in AREAS}
    spot, cuts = np.concatenate([q[0] for q in at.values()]), np.cumsum([len(q[0]) for q in at.values()])[:-1]
    ends, some = sorted({h for w in windows for h in w}), 21                            # some: members for the wind; more do not make it better
    sums = {k: np.zeros((len(ends), MEMBERS, len(spot)), "f4") for k in ("tp", "sf")}
    hours = [list(range(a + 6, b + 1, 6)) for a, b in windows]
    wind = np.zeros((sum(map(len, hours)), some, 2, len(spot)), "f4")
    with ThreadPoolExecutor(12) as pool:
        jobs = [("sum", i, *q) for i, qs in enumerate(pool.map(lambda h: parts(run, h, ("tp", "sf")), ends)) for q in qs]
        jobs += [("wind", i, *q) for i, qs in enumerate(pool.map(lambda h: parts(run, h, ("10u", "10v")), [h for q in hours for h in q])) for q in qs if q[1] < some]

        def read(job):
            what, i, var, m, url, a, b = job
            v = decode(get(url, headers={"Range": f"bytes={a}-{b}"}))[spot]
            if what == "sum":
                sums[var][i, m] = v
            else:
                wind[i, m, int(var == "10v")] = v
        list(pool.map(read, jobs))
    speed, first = np.hypot(wind[:, :, 0], wind[:, :, 1]) / KT, 0
    out = {a: {k: [] for k in FAR} for a in AREAS}
    for (a, b), hs in zip(windows, hours):
        ahead = (a - 12) / 24
        water, cold = (np.maximum(0, sums[k][ends.index(b)] - sums[k][ends.index(a)]) for k in ("tp", "sf"))
        lies, wet = depth(water, cold, L["k_aifs"]), water / 25.4
        gusts = np.sort(np.concatenate([lookup(t, [L["wide"]], speed[first:first + len(hs)].max(axis=0)) for t in L["gust_aifs"]]), axis=0) * MPH
        first += len(hs)
        mean, snow = wet.mean(axis=0), lies.mean(axis=0)
        day = {"rain": chance((wet >= 0.1).mean(axis=0), mean, ahead, L["rain0.1"]), "heavy": chance((wet >= 1).mean(axis=0), mean, ahead, L["rain1"]), "water": mean,
               "snow": chance((lies >= 1).mean(axis=0), snow, ahead, L["snow1"]), "depth": snow, "gust": middle(gusts), "high": high(gusts)}
        for k in FAR:
            for area, q in zip(AREAS, np.split(day[k], cuts)):
                out[area][k].append(q.reshape(at[area][1]))
    return {a: {k: np.stack(v) for k, v in q.items()} for a, q in out.items()}


# ---- writing -------------------------------------------------------------------------------------------------------
# One byte for each place. Chances in percent, gusts in mph. Amounts in inches on a root scale, so that a hundredth and ten inches both fit:
# inches = (byte / 12) ** 2 / 10 for rain, / 4 for snow. 255: outside the country.
ROOT = {"water": 10, "depth": 4}
DAY = ["rain", "heavy", "water", "snow", "depth", "storm", "severe", "turning", "gust", "high"]
FAR = ["rain", "heavy", "water", "snow", "depth", "gust", "high"]
SHORT = ["rain", "water", "snow", "depth", "storm", "severe", "gust", "high"]


def pack(name, v, mask):
    q = np.sqrt(np.maximum(0, v) * ROOT[name]) * 12 if name in ROOT else v if name in ("gust", "high") else v * 100
    return np.where(mask, np.clip(np.round(np.nan_to_num(q)), 0, 250), 255).astype("u1")


def write(out, name, layers):
    """Some layers in one file, one after the other."""
    (out / name).write_bytes(gzip.compress(b"".join(v.tobytes() for v in layers), 6, mtime=0))
    return {"file": name, "bytes": (out / name).stat().st_size}


def files_of(info):
    """Names of the files that belong to a forecast."""
    return {q["file"] for q in (*info["steps"]["layers"].values(), info["near"], *info["areas"].values())}


def days_from(now):
    """Starts of the ten days: each runs from 12 to 12 UTC and has the name of the date it begins on. A day with less than three hours left is over."""
    first = (now - timedelta(hours=9)).replace(hour=12, minute=0, second=0, microsecond=0)
    return [first + timedelta(days=k) for k in range(DAYS)]


def make(out, now, C=None):
    L, t0, says = dict(np.load(LEARNED)), time.time(), lambda *a: print("  ", *a, round(time.time() - t0), "s", flush=True)
    out.mkdir(parents=True, exist_ok=True)
    before = files_of(json.loads((out / "forecast.json").read_text())) if (out / "forecast.json").exists() else set()
    tag = f"-{now:%Y%m%d%H%M}.bin.gz"                              # GitHub hands out old copies for some minutes: names of their own keep two forecasts from being mixed
    far, days = newest(now, aifs_files), days_from(now)
    try:
        run = newest(now, cast_files)
    except LookupError as e:                                       # NOAA's model is an experiment and may pause: then the ten days from ECMWF stand alone
        run = None
        print("  without NOAA:", e, flush=True)
    print(f"{now:%Y-%m-%d %H:%M} UTC: NOAA from {run and f'{run:%d %b %H}'} UTC, ECMWF from {far:%d %b %H} UTC", flush=True)
    hour = lambda t, r: max(0, int((t - r).total_seconds() // 3600))
    since = lambda d, h: max(d, now.replace(hour=now.hour - now.hour % h, minute=0, second=0, microsecond=0))      # of today only what is still to come
    windows = [(hour(since(d, 6), far), hour(d + timedelta(hours=24), far)) for d in days]
    E = aifs(far, windows, L)
    says("ECMWF read")
    try:
        C = C or (casts(run) if run else None)
    except LookupError as e:
        print("  without NOAA:", e, flush=True)
    says("NOAA read")

    lat, lon = grid(*FINE)
    plane, mask, a = Plane(lat, lon), L["mask_fine"].astype(bool), AREAS["mainland"]
    coarse = np.stack([(a[3] - lat) * 4, (lon - a[0]) * 4])
    finer = lambda v: map_coordinates(v.astype("f4"), coarse, order=1, mode="nearest")
    info = {"made": f"{now:%Y-%m-%dT%H:%MZ}", "noaa": f"{run:%Y-%m-%dT%H:00Z}" if C else None, "ecmwf": f"{far:%Y-%m-%dT%H:00Z}", "casts": int(C["wind"].shape[0]) if C else 0, "members": MEMBERS,
            "fine": [FINE[0], FINE[3], FINE[4], lat.shape[1], lat.shape[0]], "root": {k: [12, v] for k, v in ROOT.items()}, "days": [], "areas": {}}
    fallen = lambda steps: (C["water"][:, steps].sum(axis=1) / 25.4, depth(C["water"][:, steps].sum(axis=1), C["snow"][:, steps].sum(axis=1), L["k_cast"]))
    share = lambda v, limit: smooth((v >= limit).mean(axis=0))

    # steps of three hours
    files = {k: [] for k in SHORT}
    for i in range(HOURS // STEP if C else 0):
        q, (wet, lies) = storms(C, L, [i]), fallen([i])
        q.update(rain=share(wet, 0.01), water=wet.mean(axis=0), snow=share(lies, 0.1), depth=lies.mean(axis=0))
        for k in SHORT:
            files[k].append(pack(k, plane(q[k]), mask))
    info["steps"] = {"from": info["noaa"] or info["ecmwf"], "hours": STEP, "n": HOURS // STEP if C else 0, "layers": {k: write(out, f"step-{k}{tag}", v) for k, v in files.items()} if C else {}}
    says("steps of three hours")

    # the days that NOAA reaches: rain and snow from both models, half and half, the storms from NOAA alone
    layers, n = [], 0
    for d in days:
        if not C or hour(d + timedelta(hours=24), run) > HOURS:
            break
        steps = list(range(hour(since(d, STEP), run) // STEP, hour(d + timedelta(hours=24), run) // STEP))
        q, (wet, lies), M = storms(C, L, steps), fallen(steps), {k: finer(v[n]) for k, v in E["mainland"].items()}
        both = {"rain": share(wet, 0.1), "heavy": share(wet, 1), "water": wet.mean(axis=0), "snow": share(lies, 1), "depth": lies.mean(axis=0)}
        layers += [pack(k, (M[k] + plane(both[k])) / 2 if k in both else plane(q[k]), mask) for k in DAY]
        n += 1
    info["near"] = {"layers": DAY, "n": n, **write(out, f"days-near{tag}", layers)}

    # all ten days from ECMWF, for each part of the country
    for area, v in E.items():
        m = L["mask_" + area].astype(bool)
        info["areas"][area] = {"grid": [AREAS[area][0], AREAS[area][3], 0.25, m.shape[1], m.shape[0]], "layers": FAR,
                               **write(out, f"days-{area}{tag}", [pack(k, v[k][i], m) for i in range(DAYS) for k in FAR])}
    info["days"] = [{"date": f"{d:%Y-%m-%d}", "from": f"{since(d, 3):%Y-%m-%dT%H:00Z}", "to": f"{d + timedelta(hours=24):%Y-%m-%dT%H:00Z}", "near": i < n, "ahead": round((windows[i][0] - 12) / 24, 2)} for i, d in enumerate(days)]
    (out / "forecast.json").write_text(json.dumps(info, separators=(",", ":")))
    for f in out.glob("*.bin.gz"):                                 # the files of the run before stay one more round, for pages that are open now
        if f.name not in files_of(info) | before:
            f.unlink()
    says(f"{sum(f.stat().st_size for f in out.glob('*.*')) / 1e6:.1f} MB written,")
    return info


def keep(out, info):
    """A copy of the evening's forecast, as it was shown, to be graded when its days are over. Evenings by NOAA's run of 12 UTC; another one only if an evening was missed, and it gives way if the evening comes after all."""
    old = sorted((out / "kept").glob("2*"))
    stamp = datetime.strptime(info["made"], "%Y-%m-%dT%H:%MZ")
    last = datetime.strptime(old[-1].name, "%Y%m%d%H") if old else datetime(2000, 1, 1)
    evening = bool(info["noaa"]) and info["noaa"][11:13] == "12"
    if old and evening and stamp - last <= timedelta(hours=12) and (json.loads((old[-1] / "forecast.json").read_text())["noaa"] or "")[11:13] != "12":
        shutil.rmtree(old.pop())                                 # it only stood in, and holds no whole second day of storms
        last = datetime(2000, 1, 1)
    if stamp - last > timedelta(hours=30) or (evening and stamp - last > timedelta(hours=12)):
        new = out / "kept" / f"{stamp:%Y%m%d%H}"
        new.mkdir(parents=True, exist_ok=True)
        for name in ("forecast.json", info["near"]["file"], info["areas"]["mainland"]["file"]):
            shutil.copy(out / name, new / name)
        print("  kept as", new.name, flush=True)
    for d in old:
        if stamp - datetime.strptime(d.name, "%Y%m%d%H") > timedelta(days=DAYS + 2):
            shutil.rmtree(d)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("out", type=Path)
    p.add_argument("--keep", action="store_true", help="keep a copy for the grading, once a day")
    p.add_argument("--now", help="make it as of this time, UTC")
    a = p.parse_args()
    made = make(a.out, datetime.fromisoformat(a.now) if a.now else datetime.now(timezone.utc).replace(tzinfo=None))
    if a.keep:
        keep(a.out, made)
