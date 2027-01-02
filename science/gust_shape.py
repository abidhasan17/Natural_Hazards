"""
How a strong gust rises and falls: one-minute wind around strong gusts at airports, 2000 to 2024 -> datasets/station-wind/data/shapes.parquet

    python science/gust_shape.py read      # the two hours around each gust from NOAA's one-minute files, about ten minutes; can be resumed
    python science/gust_shape.py make      # seconds

For every minute the files (NCEI data set 6405) have the two-minute mean and the strongest 5-second wind, 3-second since the sonic sensors,
each with its direction. That shows minutes, not seconds: the sharpest edge of a downburst is lost.
"""
import json
import sys
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
import requests

sys.path[:0] = [str(Path(__file__).resolve().parent.parent), str(Path(__file__).resolve().parent.parent / "pipeline")]
from common import DATA, RAW                                                               # noqa: E402
from science.provenance import DATASETS                                                    # noqa: E402

HOME, KEPT = DATASETS / "station-wind", RAW / "gust_shape"
FILE = "https://www.ncei.noaa.gov/data/automated-surface-observing-system-one-minute-pg1/access/{y}/{m:02d}/asos-1min-pg1-{s}-{y}{m:02d}.dat"
AGENT = {"User-Agent": "natural-hazards-record research script"}
SPAN, LEAST = 60, 50                                                  # minutes on each side; knots
SAMPLE, TOP = 3000, 5                                                 # of gusts in large-scale wind, which are many: so many by chance, and the strongest of each airport


def chosen():
    """
    Gusts of 50 knots and more with a witness and a known minute: all from thunderstorms and tropical cyclones. Of those in large-scale
    wind 3,000 by chance, which stand for all in the statistics, and the five strongest of each airport, which do not (in_sample is false).
    Chance is a checksum of airport and time, so a small change of the data does not draw a new sample.
    """
    p = pd.read_parquet(HOME / "data" / "peaks.parquet")
    p = p[(p["speed_kt"] >= LEAST) & ~p["doubtful"] & p["time_known"] & p["time_utc"].dt.year.ge(2000)].copy()
    day = p["time_utc"]
    p = p[((day + pd.Timedelta(minutes=SPAN + 800)).dt.month == (day - pd.Timedelta(minutes=SPAN + 800)).dt.month)]       # both ends in one file
    large = p[p["storm"].eq("large-scale")]
    lot = pd.Series([zlib.crc32(f"{a} {b:%Y%m%d%H%M}".encode()) for a, b in zip(large["icao"], large["time_utc"])], index=large.index)
    by_chance = set(lot.nsmallest(SAMPLE).index)
    strongest = large.sort_values("speed_kt", ascending=False, kind="stable").groupby("icao").head(TOP).index
    p["in_sample"] = ~p["storm"].eq("large-scale") | p.index.isin(by_chance)
    return p[p["in_sample"] | p.index.isin(strongest)].sort_values(["icao", "time_utc"]).reset_index(drop=True)


def parse(text, year):
    """Lines of a file -> {minute since 1970: (direction and speed of the two-minute mean, of the strongest 5 seconds)}."""
    out = {}
    for line in text.split("\n"):
        if len(line) < 60 or line[13:17] != str(year):
            continue
        n = line[29:].split()                                         # one to three visibility sensors, each with N for night or D for day, then the wind
        mark = max((k for k, v in enumerate(n[:8]) if v in ("N", "D")), default=-1)       # some stations have none, and then only the wind
        n = n[mark + 1:mark + 5]
        if len(n) < 4 or not all(v.isdigit() or v == "M" for v in n):
            continue
        local, utc = line[21:25], line[25:29]
        if not (local.isdigit() and utc.isdigit()):
            continue
        day = np.datetime64(f"{line[13:17]}-{line[17:19]}-{line[19:21]}", "D").astype(int) + (1 if utc < local else 0)
        out[int(day) * 1440 + int(utc[:2]) * 60 + int(utc[2:])] = tuple(-1 if v == "M" else int(v) for v in n)
    return out


def read(job):
    """
    The minutes around one gust, without loading the whole month. The place in the file is guessed from the time, then closed in from
    both sides, because many files have gaps of hours or days.
    """
    icao, when, local = job
    path = KEPT / f"{icao}_{when:%Y%m%d%H%M}.npz"
    if path.exists():
        return 0
    url, start = FILE.format(y=local.year, m=local.month, s=icao), pd.Timestamp(local.year, local.month, 1)
    minute, share, got = int((when - pd.Timestamp("1970-01-01")) // pd.Timedelta(minutes=1)), (local - start) / (start + pd.DateOffset(months=1) - start), {}
    first, last, piece = minute - SPAN, minute + SPAN, 50000

    def part(a, size):
        r = requests.get(url, headers={**AGENT, "Range": f"bytes={a}-{min(size - 1, a + piece - 1)}"}, timeout=60)
        r.raise_for_status()
        return parse(r.text[r.text.find("\n") + 1:] if a else r.text, local.year), len(r.content)
    try:
        r = requests.get(url, headers={**AGENT, "Range": "bytes=0-9"}, timeout=60)
        size = int(r.headers.get("Content-Range", "/0").split("/")[1]) if r.status_code == 206 else 0
        low, high, at = 0, size, share * size
        for _ in range(14 if size else 0):
            a = int(max(0, min(at - piece / 2, size - piece)))
            new, length = part(a, size)
            got.update(new)
            if new and min(new) <= last and max(new) >= first:        # arrived; the rest is in the pieces beside it
                b = a
                while min(got) > first and b > 0:
                    b = max(0, b - piece + 300)
                    more, _ = part(b, size)
                    got.update(more)
                    if not more or max(more) < first:
                        break
                b = a
                while max(got) < last and b + piece < size:
                    b += piece - 300
                    more, _ = part(b, size)
                    got.update(more)
                    if not more or min(more) > last:
                        break
                break
            if not new:
                break
            if max(new) < first:
                low = a + piece
            else:
                high = a
            if high - low < 300:                                      # the minutes are in a gap
                break
            at = a + piece / 2 + (minute - float(np.median(list(new)))) * length / len(new)
            if not low + piece / 4 < at < high - piece / 4:
                at = (low + high) / 2
    except (requests.RequestException, ValueError):
        return -1                                                     # not kept, so the next run tries again
    around = np.full((2 * SPAN + 1, 4), -1, np.int16)
    for k in range(-SPAN, SPAN + 1):
        if minute + k in got:
            around[k + SPAN] = got[minute + k]
    np.savez_compressed(path, a=around)
    return int((around[:, 3] >= 0).sum())


# ---- measures ---------------------------------------------------------------------------------------------------------------------------
def turned(a, b):
    """Angle between two directions, 0 to 180 degrees."""
    return np.abs((a - b + 180) % 360 - 180)


def measure(a):
    """
    What one gust looked like. a: 121 minutes x (direction and speed of the two-minute mean, direction and speed of the strongest seconds).
    Returns None when too much is missing. The two-minute mean of a minute covers that minute and the one before.

    gust           strongest seconds within ten minutes of the reported time; its minute is minute 0 of everything below
    gust_factor_2  gust over the larger of the two two-minute means that hold it
    gust_factor_10 gust over the mean of the ten minutes around it
    gust_factor_60 gust over the mean of the hour around it
    rise_min       minutes since the gusts of single minutes were last below half of it; NaN when they were not in the hour before
    fall_min       minutes until they are below half of it again; NaN when they are not in the hour after
    near_peak_min  minutes of these two hours with gusts of at least 80% of it
    before         mean wind 30 to 10 minutes before, as a share of the gust
    turn_deg       change of direction from then to the gust; NaN when it was nearly calm before (below 4 kt), for then the vane says nothing
    """
    a = np.where(a < 0, np.nan, a.astype(float))
    d, m, dg, g = a.T
    if np.isfinite(g).sum() < 100 or not np.isfinite(g[SPAN - 10:SPAN + 11]).any():
        return None
    z = SPAN - 10 + int(np.nanargmax(g[SPAN - 10:SPAN + 11]))
    top = g[z]
    at = lambda first, last: m[[k for k in range(z + first, z + last + 1, 2) if 0 <= k < len(m)]]           # two-minute means side by side
    mean = lambda v, least: np.nanmean(v) if np.isfinite(v).mean() >= least else np.nan
    low = np.flatnonzero(g < 0.5 * top)
    before, after = low[low < z], low[low > z]
    calm = slice(z - 30, z - 9)
    w = m[calm]
    north, east = (np.nansum(w * f(np.radians(d[calm]))) for f in (np.cos, np.sin))
    was = np.nanmean(w) if np.isfinite(w).sum() >= 15 else np.nan
    way = dg[z] if np.isfinite(dg[z]) else d[z]
    return {"minute": z - SPAN, "gust_kt": top, "gust_factor_2": top / np.nanmax(m[z:z + 2]), "gust_factor_10": top / mean(at(-3, 5), 0.8), "gust_factor_60": top / mean(at(-28, 30), 0.8),
            "rise_min": float(z - before[-1]) if len(before) else np.nan, "fall_min": float(after[0] - z) if len(after) else np.nan, "near_peak_min": int(np.sum(g >= 0.8 * top)),
            "before": was / top, "turn_deg": turned(way, np.degrees(np.arctan2(east, north)) % 360) if was >= 4 else np.nan}


STORMS = ["large-scale", "thunderstorm", "tropical cyclone"]
MEASURES = {"gust_factor_2": 3, "gust_factor_10": 3, "gust_factor_60": 3, "rise_min": 0, "fall_min": 0, "last_min": 0, "near_peak_min": 0, "before": 3, "turn_deg": 1}      # decimals for the page


def make():
    """-> shapes.parquet (one row for each gust), minutes.parquet (its curves), and two kinds of files for the page."""
    q, rows, curves = chosen(), [], []
    for r in q.itertuples():
        path = KEPT / f"{r.icao}_{r.time_utc:%Y%m%d%H%M}.npz"
        if not path.exists():
            continue
        a = np.load(path)["a"]
        x = measure(a)
        if x is None or abs(x["gust_kt"] - r.speed_kt) > 3:           # the minutes must show the gust that the report names
            continue
        rows.append({"icao": r.icao, "time_utc": r.time_utc, "time_local_standard": r.time_local_standard, "storm": r.storm, "cyclone": r.cyclone, "in_sample": r.in_sample, "reported_kt": r.speed_kt, **x})
        curves.append(a)
    d, c = pd.DataFrame(rows), np.stack(curves)
    d["last_min"] = d["rise_min"] + d["fall_min"] - 1                 # minutes in a row with gusts of at least half of it; empty when it began or ended outside the two hours
    print(len(q), "gusts chosen,", len(d), "with their minutes", d["storm"].value_counts().to_dict())

    out = HOME / "data"
    keep = d.rename(columns={"minute": "minute_of_gust"}).assign(time_utc=d["time_utc"].astype("datetime64[ms]"), time_local_standard=d["time_local_standard"].astype("datetime64[ms]"))
    keep = keep.round({"gust_factor_2": 3, "gust_factor_10": 3, "gust_factor_60": 3, "before": 3, "turn_deg": 1})
    keep.to_parquet(out / "shapes.parquet", index=False, compression="snappy")
    n, width = len(d), c.shape[1]
    flat = pd.DataFrame(c.reshape(-1, 4), columns=["mean_direction_deg", "mean_speed_kt", "gust_direction_deg", "gust_speed_kt"])
    flat = flat.astype("Int16").mask(flat < 0)
    flat.insert(0, "icao", pd.Categorical(np.repeat(d["icao"].to_numpy(), width)))
    flat.insert(1, "time_utc", np.repeat(keep["time_utc"].to_numpy(), width))
    flat.insert(2, "minute", np.tile(np.arange(-SPAN, SPAN + 1, dtype=np.int16), n))
    flat.to_parquet(out / "minutes.parquet", index=False, compression="snappy", row_group_size=200000)

    # --- for the page: curves of the middle half, and the distribution of each measure
    some = lambda v, k: [None if x != x else round(float(x), k) for x in v]
    page = {"gusts": {}, "least_kt": LEAST, "minutes": [-SPAN, SPAN], "curves": {}, "measures": {}}
    for storm in STORMS:
        g = d[d["storm"].eq(storm) & d["in_sample"]]
        page["gusts"][storm] = len(g)
        lined = np.full((len(g), width, 2), np.nan)                   # every gust moved to minute 0
        for k, (i, z) in enumerate(zip(g.index, g["minute"])):
            a = np.where(c[i] < 0, np.nan, c[i].astype(float))[:, [3, 1]] / g.at[i, "gust_kt"]
            first = max(0, -z)
            part = a[max(0, z):width + min(0, z)]
            lined[k, first:first + len(part)] = part
        with np.errstate(all="ignore"):
            page["curves"][storm] = {name: [some(v, 3) for v in np.nanquantile(lined[:, :, k], [0.05, 0.25, 0.5, 0.75, 0.95], axis=0)] for k, name in enumerate(("gust", "mean"))}
        for name, digits in MEASURES.items():
            v = g[name]
            beyond = int(v.isna().sum()) if name.endswith("_min") else 0          # longer than the hour that was looked at
            v = np.sort(v.dropna().to_numpy(float))
            full = len(v) + beyond
            marks = {p: (None if (k := int(np.ceil(p * full)) - 1) >= len(v) else round(float(v[max(0, k)]), digits)) for p in (0.05, 0.25, 0.5, 0.75, 0.95)}
            page["measures"].setdefault(name, {})[storm] = {"n": full, "beyond": beyond, "q": list(marks.values()), "v": some(v[np.unique(np.linspace(0, len(v) - 1, 240).round().astype(int))], digits)}
    web = DATA / "stations"
    page["airports"] = sorted(d["icao"].unique())
    (web / "shapes.json").write_text(json.dumps(page, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    (web / "minutes").mkdir(exist_ok=True)
    for old in (web / "minutes").glob("*.json"):
        old.unlink()
    for icao, g in d.groupby("icao"):
        g = g.sort_values("gust_kt", ascending=False, kind="stable")
        (web / "minutes" / f"{icao}.json").write_text(json.dumps([{"time": f"{r['time_local_standard']:%Y-%m-%dT%H:%M}", "storm": STORMS.index(r["storm"]), "name": r["cyclone"], "at": int(r["minute"]), "kt": int(r["gust_kt"]),
            **{k: None if r[k] != r[k] else round(float(r[k]), v) for k, v in MEASURES.items()}, "gust": c[i, :, 3].tolist(), "mean": c[i, :, 1].tolist(), "from": c[i, :, 0].tolist()} for i, r in g.iterrows()], separators=(",", ":"), ensure_ascii=False, allow_nan=False), encoding="utf-8")
    size = [f.stat().st_size for f in (web / "minutes").glob("*.json")]
    print("shapes", round((out / "shapes.parquet").stat().st_size / 1e6, 2), "MB, minutes", round((out / "minutes.parquet").stat().st_size / 1e6, 2), "MB;", len(size), "files for the page,", round(sum(size) / 1e6, 1), "MB, the largest", max(size) // 1000, "KB")
    return d, c


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else "make"
    if what == "read":
        KEPT.mkdir(parents=True, exist_ok=True)
        q = chosen()
        jobs = list(zip(q["icao"], q["time_utc"], q["time_local_standard"]))
        print(len(jobs), "gusts,", q["storm"].value_counts().to_dict(), flush=True)
        done = empty = 0
        with ThreadPoolExecutor(24) as pool:
            for n in pool.map(read, jobs):
                done, empty = done + 1, empty + (n == 0)
                if done % 1000 == 0:
                    print(done, "read", flush=True)
        print(done, "read,", empty, "without data")
    else:
        make()
