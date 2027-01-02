"""
Tropical cyclones at airports, 1997 to 2024: what was measured, and what the website's wind model says there
-> datasets/station-wind/data/cyclones.parquet, datasets/station-wind/cyclone-model.json, data/cyclone-gusts.json (read by the hurricane pages),
   data/cyclone-gaps.json (read by the page on wind engineering)

    python science/cyclone_gusts.py          # half a minute; needs science/station_wind.py first, and Node.js for the model

A row is one tropical cyclone at one airport. Counted are the whole local days on which its center was within 300 km, while it was tropical or
subtropical and had 34 knots or more. Measured and modeled gust are both the strongest of these days, so like is compared with like, and days
with little wind are not left out. The model is the one of the page (assets/js/vortex.js, run unchanged by science/cyclone_model.mjs): a
Holland (1980) profile on the best track, one-minute wind at 10 m over open water. Airports stand on land, on grass. So the model should be
too strong there, by a share that this program measures.

What the comparison is not: fully independent. The people who draw the best track have seen some of these measurements. They use them for the
strongest wind and the size of a storm, not for the wind at a given airport.
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "pipeline")]
from common import DATA, RAW                                                               # noqa: E402
from science.provenance import DATASETS                                                    # noqa: E402

HOME, KEPT, EPOCH = DATASETS / "station-wind" / "data", RAW / "station_wind", pd.Timestamp("1970-01-01")
YEARS = range(1997, 2025)
GUST = 1.11                                                            # 3-second gust from a one-minute wind, at sea: Harper, Kepert and Ginger (2010), as on the page
STRONG, LOST = 50, 3.0                                                 # test where the model has gusts of 50 knots and more; hours without a wind that make a passage "lost"


def storms():
    """Season files of the page, first time of each storm, and the storm behind a name like 'Laura 2020'."""
    files, start, sid = [], {}, {}
    for y in YEARS:
        f = DATA / "seasons" / f"{y}.json"
        files.append(str(f))
        for r in json.loads(f.read_text(encoding="utf-8"))["storms"]:
            start[r["sid"]] = pd.Timestamp(r["t0"]).tz_localize(None)
            if r["basin"] in ("NA", "EP"):
                sid.setdefault(f"{r['name'].title()} {y}", []).append(r["sid"])
    return files, start, {k: v[0] for k, v in sid.items() if len(v) == 1}


def silence(s, rows):
    """Longest time without a report that has a wind, in hours, within six hours of the model's strongest wind. Instruments often go on with pressure alone."""
    seen, out = {}, []
    for station, t in rows:
        year = (EPOCH + pd.Timedelta(minutes=t)).year
        if (station, year) not in seen:
            path = KEPT / str(year) / f"{station}.npz"
            d = np.load(path) if path.exists() else {}
            seen[station, year] = np.sort(d["seen_t"][d["seen_kt"] >= 0]) if "seen_t" in d else np.zeros(0)
        a = seen[station, year]
        inside = a[(a > t - 360) & (a < t + 360)]
        out.append(float(np.diff(np.r_[t - 360, inside, t + 360]).max()) / 60)
    return out


def model(ask):
    return json.loads(subprocess.run(["node", str(ROOT / "science" / "cyclone_model.mjs")], input=json.dumps({"tropical": ["TS", "HU", "TD", "SS", "SD", "TY", "NR"], **ask}), capture_output=True, text=True, check=True).stdout)


def measured(s, want):
    """For (airport, first day, last day, day of the model's strongest wind): the strongest gust of these days, and whether the model's day has a value at all."""
    from science import station_wind as W
    number = lambda d: ((pd.to_datetime(d) - EPOCH) // pd.Timedelta(days=1)).to_numpy()
    p, change = pd.read_parquet(HOME / "peaks.parquet"), pd.read_parquet(HOME / "instruments.parquet").sort_values("from")
    P = {k: {d: None if bad else (v, a, t, g) for d, bad, v, a, t, g in zip(number(g_["date"]), g_["doubtful"], g_["speed_kt"], g_["adjusted_kt"], g_["time_utc"], g_["direction_deg"])} for k, g_ in p.groupby("icao")}
    weak = pd.concat([W.daily("WSF5", y) for y in YEARS], ignore_index=True)                # the daily archive, for days with less than 30 knots
    weak = weak[weak["v"] * W.KNOT < W.LEAST]
    L = {k: dict(zip(number(g["date"]), g["v"] * W.KNOT)) for k, g in weak.groupby("id")}
    ids, F, none = {q.icao: "USW000" + q.isd_station[-5:] for q in s.itertuples()}, {k: (number(g["from"]), g["factor"].to_numpy()) for k, g in change.groupby("icao")}, (np.nan, np.nan, pd.NaT, np.nan)

    def on(icao, d):
        if d in P.get(icao, {}):
            return P[icao][d]
        v = L.get(ids[icao], {}).get(d)
        if v is None:
            return None
        since, factor = F.get(icao, (np.array([-10 ** 6]), np.array([1.0])))
        return round(v, 1), round(v * factor[max(0, np.searchsorted(since, d, side="right") - 1)], 1), pd.NaT, np.nan
    out = []
    for icao, first, last, top in want:
        have = [q for q in (on(icao, d) for d in range(first, last + 1)) if q]
        out.append((*max(have, key=lambda q: q[0], default=none), on(icao, top) is not None))
    return pd.DataFrame(out, columns=["kt", "adj", "at", "deg", "whole"])


def table():
    s = pd.read_parquet(HOME / "stations.parquet")
    files, start, sid = storms()
    name, airports = {v: k for k, v in sid.items()}, s[["icao", "lat", "lon", "utc_offset_standard_h"]].values.tolist()
    part = ("h", "kt", "from", "km", "rm", "w", "side")
    columns = ["sid", "icao", "nearest", "first", "last", *(f"top_{k}" for k in part), *(f"then_{k}" for k in part[1:])]
    x = pd.DataFrame(model({"storms": files, "airports": airports, "times": {}}), columns=columns)
    x = x[x["sid"].isin(name)].reset_index(drop=True)
    top, zone = x["sid"].map(start) + pd.to_timedelta(x["top_h"], unit="h"), x["icao"].map(s.set_index("icao")["utc_offset_standard_h"])
    g = measured(s, zip(x["icao"], x["first"], x["last"], ((top + pd.to_timedelta(zone, unit="h") - EPOCH) // pd.Timedelta(days=1)).astype(int)))
    hour = (g["at"] - x["sid"].map(start)).dt.total_seconds() / 3600
    y = pd.DataFrame(model({"storms": files, "airports": airports, "times": {f"{a} {b}": h for a, b, h in zip(x["sid"], x["icao"], hour) if h == h}}), columns=columns)
    y = x[["sid", "icao"]].merge(y, how="left", on=["sid", "icao"])
    minute, station = ((top - EPOCH) / pd.Timedelta(minutes=1)).to_numpy(), x["icao"].map(s.set_index("icao")["isd_station"])
    return pd.DataFrame({"icao": x["icao"], "storm_id": x["sid"], "cyclone": x["sid"].map(name), "first_day": EPOCH + pd.to_timedelta(x["first"], unit="D"), "last_day": EPOCH + pd.to_timedelta(x["last"], unit="D"), "nearest_km": x["nearest"].round(1),
                         "gust_kt": g["kt"], "gust_adjusted_kt": g["adj"], "gust_time_utc": g["at"], "gust_direction_deg": g["deg"], "gust_distance_km": y["then_km"].round(1), "gust_side_deg": y["then_side"].round(0),
                         "model_day_measured": g["whole"], "hours_without_wind": np.round(silence(s, zip(station, minute)), 1),
                         "model_wind_kt": x["top_kt"].round(1), "model_time_utc": top.dt.round("min"), "model_direction_deg": x["top_from"].round(0), "model_distance_km": x["top_km"].round(1), "model_radius_km": x["top_rm"].round(1), "storm_wind_kt": x["top_w"].round(0),
                         "model_wind_then_kt": y["then_kt"].round(1), "model_direction_then_deg": y["then_from"].round(0)}).sort_values(["model_time_utc", "icao"], ignore_index=True), s


def middle(v):
    return [round(float(q), 3) for q in np.nanpercentile(v, [50, 25, 75])]


def results(t):
    """How the model does where it is strong and the airport kept reporting."""
    strong = t[t["model_wind_kt"] * GUST >= STRONG]
    whole = strong["gust_kt"].notna() & strong["model_day_measured"] & (strong["hours_without_wind"] < LOST)
    w = strong[whole].copy()
    gaps = [[a, b, len(g := strong[(strong["model_wind_kt"] * GUST >= a) & (strong["model_wind_kt"] * GUST < b)]), round(float((g["hours_without_wind"] >= LOST).mean()), 3)] for a, b in ((50, 60), (60, 70), (70, 80), (80, 200))]
    w["model"], w["ratio"], w["year"] = w["model_wind_kt"] * GUST, w["gust_adjusted_kt"] / (w["model_wind_kt"] * GUST), w["model_time_utc"].dt.year
    w["turn"] = (w["gust_direction_deg"] - w["model_direction_then_deg"] + 180) % 360 - 180
    w["late"] = (w["gust_time_utc"] - w["model_time_utc"]).dt.total_seconds() / 3600
    dice, groups = np.random.default_rng(1), [g for _, g in w.groupby("storm_id")]
    again = [pd.concat([groups[i] for i in dice.integers(0, len(groups), len(groups))]) for _ in range(1000)]           # whole storms are drawn again
    span = lambda f: [round(float(q), 3) for q in np.percentile([f(g) for g in again], [2.5, 97.5])]
    # the share is learned from the storms of even years and tried on those of odd years
    share, test = float(w.loc[w["year"] % 2 == 0, "ratio"].median()), w[w["year"] % 2 == 1]
    miss = test["gust_adjusted_kt"] - share * test["model"]
    flat = (test["gust_adjusted_kt"] - w.loc[w["year"] % 2 == 0, "gust_adjusted_kt"].median()).abs()                      # what one gets without any model: always the usual gust
    bands = []
    for what, edges, v in (("gust in the model, kt", [50, 60, 70, 80, 200], w["model"]), ("distance from the center, km", [0, 50, 100, 200, 900], w["model_distance_km"]), ("in radii of maximum wind", [0, 1, 2, 4, 99], w["model_distance_km"] / w["model_radius_km"]), ("years", [1997, 2006, 2015, 2025], w["year"])):
        for a, b in zip(edges, edges[1:]):
            g = w.loc[(v >= a) & (v < b), "ratio"]
            bands.append([what, a, b, len(g), *middle(g)])
    return {"gust": GUST, "from_kt": STRONG, "passages": len(w), "storms": len(groups), "airports": int(w["icao"].nunique()), "lost": int((~whole).sum()), "gaps": gaps, "correlation": round(float(w["model"].corr(w["gust_adjusted_kt"])), 2),
            "ratio": middle(w["ratio"]), "ratio_interval": span(lambda g: g["ratio"].median()), "ratio_90": [round(float(q), 3) for q in w["ratio"].quantile([.05, .95])], "bands": bands,
            "test": {"share": round(share, 3), "passages": len(test), "storms": int(test["storm_id"].nunique()), "median_miss_kt": round(float(miss.median()), 1), "typical_miss_kt": round(float(miss.abs().median()), 1), "mean_miss_kt": round(float(miss.abs().mean()), 1), "typical_miss_without_model_kt": round(float(flat.median()), 1), "mean_miss_without_model_kt": round(float(flat.mean()), 1), "within_10_kt": round(float((miss.abs() <= 10).mean()), 3), "typical_miss": round(float((miss.abs() / test["gust_adjusted_kt"]).median()), 3)},
            "turn": middle(w["turn"]), "turn_interval": span(lambda g: g["turn"].median()), "turn_within_30": round(float((w["turn"].dropna().abs() <= 30).mean()), 3),
            "late_h": middle(w["late"]), "late_within_3": round(float((w["late"].dropna().abs() <= 3).mean()), 3)}


def page(t, s, r):
    """One small file for the hurricane pages: only passages with something to show."""
    show, start = t[(t["gust_kt"] >= 30) | (t["model_wind_kt"] * GUST >= STRONG)], storms()[1]
    out, num = {}, lambda v, n=1: None if v != v else round(float(v), n) if n else int(round(float(v)))
    for q in show.itertuples():
        hour = lambda when: None if when is pd.NaT else round((when - start[q.storm_id]).total_seconds() / 3600, 3)
        out.setdefault(q.storm_id, []).append([q.icao, num(q.gust_kt), num(q.gust_adjusted_kt), hour(q.gust_time_utc), num(q.gust_direction_deg, 0), num(q.gust_distance_km, 0), num(q.nearest_km, 0), num(q.model_wind_kt), hour(q.model_time_utc), num(q.model_distance_km, 0), num(q.model_wind_then_kt), num(q.model_direction_then_deg, 0), None if q.model_day_measured and q.hours_without_wind < LOST else 1])
    used = set(show["icao"])
    names = {q.icao: [q.name.title(), q.state, round(q.lat, 4), round(q.lon, 4)] for q in s.itertuples(index=False) if q.icao in used}
    path = DATA / "cyclone-gusts.json"
    path.write_text(json.dumps({"first": YEARS[0], "last": YEARS[-1], "columns": ["airport", "strongest gust, kt", "adjusted to today's instrument, kt", "hour of the storm", "direction, degrees", "distance then, km", "nearest, km", "model: strongest one-minute wind over water, kt", "hour", "distance, km", "model at the time of the gust, kt", "its direction, degrees", "1: the wind is missing around its peak"],
                                "result": r, "airports": names, "storms": out}, separators=(",", ":"), ensure_ascii=False, allow_nan=False), encoding="utf-8")
    # where the yearly maxima of an airport may lack the strongest gust
    gone = t[(t["model_wind_kt"] * GUST >= STRONG) & ((t["hours_without_wind"] >= LOST) | ~t["model_day_measured"] | t["gust_kt"].isna())].sort_values("model_wind_kt", ascending=False)
    (DATA / "cyclone-gaps.json").write_text(json.dumps({k: [[q.cyclone, q.storm_id.lower(), num(q.model_wind_kt * GUST * r["ratio"][0]), num(q.gust_kt)] for q in g.itertuples()] for k, g in gone.groupby("icao")}, separators=(",", ":"), ensure_ascii=False, allow_nan=False), encoding="utf-8")
    print(path.name, round(path.stat().st_size / 1e3), "KB,", len(out), "storms,", len(show), "passages,", len(names), "airports")


def main():
    t, s = table()
    d = t.assign(**{c: t[c].astype("datetime64[ms]") for c in ("gust_time_utc", "model_time_utc", "first_day", "last_day")})
    d.to_parquet(HOME / "cyclones.parquet", index=False, compression="snappy")
    r = results(t)
    print(len(t), "passages,", t["storm_id"].nunique(), "storms,", t["gust_kt"].notna().sum(), "with a measured gust,", (t["gust_kt"] >= 30).sum(), "of 30 knots or more")
    (HOME.parent / "cyclone-model.json").write_text(json.dumps(r, indent=1), encoding="utf-8")
    print(json.dumps(r, indent=1))
    page(t, s, r)


if __name__ == "__main__":
    main()
