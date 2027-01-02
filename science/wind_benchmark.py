"""
A benchmark for parametric wind fields of moving tornadoes -> datasets/tornado-wind-benchmark/

    python science/wind_benchmark.py read        # once: damage points, airport instruments, one-minute records, about ten minutes
    python science/wind_benchmark.py make        # about a minute

What can test a wind field that was made from a damage survey? Not the survey itself: its width, its strongest wind and its rating
went into the model, so they cannot be wrong afterwards. This benchmark keeps the two sides apart.

  Given to the model: the line of the track, when it began and ended, its greatest width, its rating.
  Held against it:    1. what instruments at airports measured while the tornado passed (stations, minutes);
                      2. the directions in which trees and other things fell (directions);
                      3. the degree of damage at single places (damage), without the places that set the rating and the width.

Only the first is a measurement of wind. The second is a measurement of something the wind did. The third is a judgment.
"""
import io
import json
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
import requests
import shapely

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "pipeline")]
from common import RAW                                                                       # noqa: E402

VERSION, HOME, BASE = "0.9.0", ROOT / "datasets" / "tornado-wind-benchmark", RAW / "benchmark"
POINTS = "https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer/0/query"
STATIONS = "https://www.ncei.noaa.gov/access/homr/file/asos-stations.txt"
MINUTES = "https://mesonet.agron.iastate.edu/cgi-bin/request/asos1min.py"
FIELDS = "objectid,stormdate,surveydate,event_id,damage,damage_txt,dod,dod_txt,efscale,damage_dir,windspeed,lat,lon,office,gps_horiz_accuracy,qc,path_guid,globalid"      # no comments: they can hold names
AGENT = {"User-Agent": "natural-hazards-record research script"}
NEAR, HALF_HOUR = 3.0, pd.Timedelta(minutes=60)                       # km from the instrument; time before and after
KM = 111.195


# ---- reading ------------------------------------------------------------------------------------------------------------------
def ask(url, **p):
    for k in range(6):
        try:
            r = requests.get(url, params=p, headers=AGENT, timeout=90)
            if r.ok and '"error"' not in r.text[:60]:
                return r.text
        except requests.RequestException:
            pass
        time.sleep(3 * (k + 1))
    raise SystemExit(f"no answer from {url}")


def points():
    """All damage points of the Damage Assessment Toolkit, in pages of 2,000."""
    path = RAW / "dat_points.parquet"
    if not path.exists():
        ids = sorted(json.loads(ask(POINTS, f="json", where="1=1", returnIdsOnly="true"))["objectIds"])
        parts = [ids[i:i + 2000] for i in range(0, len(ids), 2000)]
        page = lambda p: [x["attributes"] for x in json.loads(ask(POINTS, f="json", where=f"objectid BETWEEN {p[0]} AND {p[-1]}", outFields=FIELDS, returnGeometry="false", resultRecordCount=2000, orderByFields="objectid"))["features"]]
        with ThreadPoolExecutor(4) as pool:
            pd.DataFrame([x for q in pool.map(page, parts) for x in q]).to_parquet(path)
    return pd.read_parquet(path)


def instruments():
    """Airport stations with the place of their instruments, from the station history of NCEI."""
    path = RAW / "asos" / "asos-stations.txt"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(ask(STATIONS))
    rows = path.read_text().split("\n")
    at, cuts = 0, []
    for dashes in rows[1].split(" "):
        cuts.append((rows[0][at:at + len(dashes)].strip(), at, at + len(dashes)))
        at += len(dashes) + 1
    d = pd.DataFrame([{n: r[a:b].strip() for n, a, b in cuts if n} for r in rows[2:] if r.strip()])
    d[["LAT", "LON"]] = d[["LAT", "LON"]].apply(pd.to_numeric, errors="coerce")
    return d[d["LAT"].notna() & d["CALL"].ne("")].rename(columns={"CALL": "station", "NAME": "name", "ST": "state", "LAT": "lat", "LON": "lon", "WBAN": "wban"})[["station", "name", "state", "lat", "lon", "wban"]].reset_index(drop=True)


def tornadoes():
    home = ROOT / "datasets" / "us-tornado" / "data"
    t = pd.read_parquet(home / "tornadoes.parquet").merge(pd.read_parquet(home / "tracks.parquet", columns=["tornado_id", "wkt"]), on="tornado_id")
    return t.assign(line=shapely.from_wkt(t["wkt"].to_numpy()), rating=t["rating"].astype("float64"), width_yd=t["width_yd"].astype("float64"), wind_mph=t["wind_mph"].astype("float64"), duration_min=t["duration_min"].astype("float64"))


def local(line, lat, lon):
    """A line in km east and north of a place."""
    c = np.cos(np.radians(lat))
    return shapely.transform(line, lambda p: np.column_stack([(p[:, 0] - lon) * c * KM, (p[:, 1] - lat) * KM]))


def beside(line, x, y):
    """For points in the km of `line`: way along the line, distance to the left of it (negative: right), whether they lie beyond an end, heading there."""
    p = shapely.points(x, y)
    s, d = shapely.line_locate_point(line, p), shapely.distance(line, p)
    c = shapely.get_coordinates(line)
    step = np.hypot(*np.diff(c, axis=0).T)
    at = np.r_[0, np.cumsum(step)]
    k = np.clip(np.searchsorted(at, s, side="right") - 1, 0, len(step) - 1)
    ux, uy = (np.diff(c, axis=0) / np.maximum(step, 1e-9)[:, None])[k].T
    side = np.sign(ux * (y - c[k, 1]) - uy * (x - c[k, 0]))
    beyond = ((s <= 1e-9) | (s >= at[-1] - 1e-9)) & (np.abs(ux * (y - c[k, 1]) - uy * (x - c[k, 0])) < d - 0.025)
    return s, d * np.where(side == 0, 1, side), beyond, np.degrees(np.arctan2(ux, uy)) % 360


def passes(t, s):
    """Tornadoes since 2000 whose track passes an instrument within NEAR km, not beyond its ends."""
    t = t[t["begin_utc"] >= "2000-01-01"]
    t = t[shapely.get_type_id(t["line"].to_numpy()) == 1].reset_index(drop=True)
    tree, out = shapely.STRtree(t["line"].to_numpy()), []
    for r in s.itertuples():
        for i in tree.query(shapely.box(r.lon - 0.06, r.lat - 0.04, r.lon + 0.06, r.lat + 0.04)):
            line = local(t["line"][i], r.lat, r.lon)
            along, left, beyond, heading = (v[0] for v in beside(line, np.zeros(1), np.zeros(1)))
            if abs(left) <= NEAR and not beyond:
                out.append({"tornado_id": t["tornado_id"][i], "station": r.station, "left_km": left, "along_km": along, "heading_deg": heading, "track_km": line.length})
    return pd.DataFrame(out)


def minute_file(q):
    return BASE / "minutes" / f"{q.tornado_id}_{q.station}.csv"


def read():
    points()
    t, s = tornadoes(), instruments()
    p = passes(t, s).merge(t[["tornado_id", "begin_utc", "end_utc"]], on="tornado_id")
    (BASE / "minutes").mkdir(parents=True, exist_ok=True)

    def one(q):
        f = minute_file(q)
        if f.exists():
            return 0
        a, b = q.begin_utc - HALF_HOUR, (q.end_utc if pd.notna(q.end_utc) else q.begin_utc) + HALF_HOUR
        text = ask(MINUTES, station=q.station, vars="sknt,drct,gust_sknt,gust_drct,pres1,pres2,pres3,tmpf,dwpf,precip", sts=f"{a:%Y-%m-%dT%H:%MZ}", ets=f"{b:%Y-%m-%dT%H:%MZ}", sample="1min", what="download", tz="UTC")
        f.write_text(text)
        time.sleep(0.5)
        return 1
    with ThreadPoolExecutor(2) as pool:
        print(len(p), "passes,", sum(pool.map(one, p.itertuples())), "read now")



# ---- making ---------------------------------------------------------------------------------------------------------------------
SCALE = "https://www.spc.noaa.gov/efscale/ef-ttu.pdf"
TYPICAL = [75, 98, 123, 150, 183, 210]                                # mph, middle of each class of the EF scale; EF5 has no top


def scale():
    """Expected, lower and upper wind of each degree of damage, from the document of Texas Tech University (2006, revision 2) at the Storm Prediction Center."""
    kept = ROOT / "science" / "ef_scale.csv"
    if not kept.exists():
        import pymupdf
        path = RAW / "efscale" / "ef-ttu.pdf"
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(requests.get(SCALE, headers=AGENT, timeout=90).content)
        rows = []
        for page in pymupdf.open(path):
            text = page.get_text()
            m, heads = re.search(r"(?i)exp\s*\**\s*\n\s*LB\s*\n\s*UB\s*\n", text), re.findall(r"(?m)^\s*(\d{1,2})\.\s+([A-Z][A-Z][^\n]*)", text)
            if not m or not heads:
                continue
            body, want, j = [b.strip() for b in text[m.end():].split("\n")], 1, 0
            three = lambda n: n + 2 < len(body) and all(re.fullmatch(r"\d{2,3}", body[n + q]) for q in range(3))
            while j < len(body):
                n = j + 1
                if body[j] == str(want):
                    while n < len(body) and not three(n):
                        n += 1
                    if n >= len(body):
                        break
                    rows.append([int(heads[-1][0]), re.sub(r"\s+", " ", heads[-1][1]).strip(), want, re.sub(r"\s+", " ", " ".join(body[j + 1:n])).strip(), *map(int, body[n:n + 3])])
                    want, n = want + 1, n + 3
                j = n
        d = pd.DataFrame(rows, columns=["di", "indicator", "dod", "damage", "expected_mph", "lower_mph", "upper_mph"]).sort_values(["di", "dod"])
        assert d["di"].nunique() == 28 and (d["lower_mph"] < d["expected_mph"]).all() and (d["expected_mph"] < d["upper_mph"]).all()
        d.to_csv(kept, index=False)
    return pd.read_csv(kept)


def matched(p, t):
    """Each damage point with the one surveyed track it can belong to: within 18 hours, near the line, and no other line that is nearly as near."""
    t = t[t["track_kind"].eq("surveyed") & t["begin_utc"].ge("2010-01-01")].reset_index(drop=True)
    half = (t["width_yd"].fillna(50) * 0.0009144 / 2).clip(lower=0.025).to_numpy()
    reach, bounds, when = 1.5 * half + 0.1, shapely.bounds(t["line"].to_numpy()), pd.to_datetime(p["stormdate"], unit="ms")
    begin, out = t["begin_utc"].to_numpy(), []
    for day, g in p.groupby(when.dt.floor("D")):
        x, y = g["lon"].to_numpy(), g["lat"].to_numpy()
        for i in np.flatnonzero((begin >= np.datetime64(day) - np.timedelta64(18, "h")) & (begin <= np.datetime64(day) + np.timedelta64(42, "h"))):
            m, (w, s, e, n) = 0.02 + reach[i] / 90, bounds[i]
            k = np.flatnonzero((x > w - m) & (x < e + m) & (y > s - m) & (y < n + m))
            if len(k):
                la, lo = (s + n) / 2, (w + e) / 2
                along, left, beyond, heading = beside(local(t["line"][i], la, lo), (x[k] - lo) * np.cos(np.radians(la)) * KM, (y[k] - la) * KM)
                ok = (np.abs(left) <= reach[i]) & ~beyond
                out.append(pd.DataFrame({"row": g.index[k[ok]], "i": i, "along_km": along[ok], "left_m": left[ok] * 1000, "heading_deg": heading[ok], "rel": np.abs(left[ok]) / half[i]}))
    m = pd.concat(out, ignore_index=True)
    m = m[np.abs(when[m["row"]].to_numpy() - begin[m["i"]]) <= np.timedelta64(18, "h")].sort_values("rel", kind="stable")
    first, other = m.drop_duplicates("row").set_index("row"), m[m.duplicated("row")].drop_duplicates("row").set_index("row")["rel"]
    other = other.reindex(first.index)
    m = first[other.isna() | (other > 2 * first["rel"] + 0.5)]
    return m.assign(tornado_id=t["tornado_id"].to_numpy()[m["i"]]).drop(columns=["i", "rel"]).join(p).reset_index(drop=True)


def minutes(p):
    """One-minute records of all passes, and what they show within ten minutes of the closest approach."""
    rows, seen = [], []
    for q in p.itertuples():
        f = minute_file(q)
        d = pd.read_csv(f, na_values=["M"]) if f.exists() else pd.DataFrame()
        if len(d) < 30:
            continue
        lasts = (q.end_utc - q.begin_utc).total_seconds() / 60 if pd.notna(q.end_utc) else 0
        at, near = pd.to_datetime(d["valid(UTC)"]), (q.begin_utc + pd.Timedelta(minutes=lasts * min(1, q.along_km / max(q.track_km, 0.01)))).round("min")
        m = ((at - near).dt.total_seconds() / 60).round().astype(int)
        kt, hpa = (lambda c: pd.to_numeric(d[c], errors="coerce") * 0.514444), d[["pres1", "pres2", "pres3"]].apply(pd.to_numeric, errors="coerce").median(axis=1) * 33.8639
        e = pd.DataFrame({"tornado_id": q.tornado_id, "station": q.station, "time_utc": at, "minute": m, "wind_ms": kt("sknt").round(2), "wind_from_deg": pd.to_numeric(d["drct"], errors="coerce"), "gust_ms": kt("gust_sknt").round(2), "gust_from_deg": pd.to_numeric(d["gust_drct"], errors="coerce"),
                          "pressure_hpa": hpa.round(2), "temperature_c": ((pd.to_numeric(d["tmpf"], errors="coerce") - 32) / 1.8).round(1), "dewpoint_c": ((pd.to_numeric(d["dwpf"], errors="coerce") - 32) / 1.8).round(1), "rain_mm": (pd.to_numeric(d["precip"], errors="coerce") * 25.4).round(2)})
        e = e[e["minute"].between(-60, 60)].reset_index(drop=True)
        rows.append(e)
        w, far = e["minute"].between(-10, 10), e["minute"].abs().between(15, 60)
        calm = hpa.reindex(e.index).rolling(21, center=True, min_periods=8).median()
        dp, gust = (e["pressure_hpa"] - calm).where(w), e["gust_ms"].where(w)
        k = gust.idxmax() if gust.notna().any() else None
        seen.append({"tornado_id": q.tornado_id, "station": q.station, "closest_utc": near, "minutes_known": int(gust.notna().sum()), "gust_ms": gust.max(), "gust_minute": None if k is None else int(e["minute"][k]), "gust_from_deg": None if k is None else e["gust_from_deg"][k],
                     "gust_before_after_ms": e["gust_ms"].where(far).max(), "pressure_dip_hpa": round(float(-dp.min()), 2) if dp.notna().any() else None, "dip_minute": int(e["minute"][dp.idxmin()]) if dp.notna().any() else None, "record_breaks_off": bool(gust[e["minute"].between(0, 10)].isna().sum() >= 5 and e.loc[e["minute"].between(-10, -1), "gust_ms"].notna().sum() >= 8)})
    return pd.concat(rows, ignore_index=True), pd.DataFrame(seen)


def make():
    t, s, e = tornadoes(), instruments(), scale()
    p = points()
    p = p[p["lat"].between(13, 72) & p["lon"].between(-170, -60)].reset_index(drop=True)
    m = matched(p, t)
    m = m.merge(t[["tornado_id", "rating"]], on="tornado_id")
    m["point_id"], m["di"], m["dod"] = m["objectid"].astype(int), m["damage"].where(m["damage"].between(1, 28)), m["dod"].where(m["dod"] >= 1)
    # ---- directions
    m["toward_deg"] = pd.to_numeric(m["damage_dir"].str.extract(r"/([\d.]+)$")[0], errors="coerce")
    d = m[m["toward_deg"].notna()].copy()
    d["toward_deg"] %= 360
    d["lean_deg"] = (-(d["toward_deg"] - d["heading_deg"] + 180) % 360 - 180).round(1)
    d["tree"] = d["di"].isin([27, 28])
    d["use"] = np.select([~d["tree"], d["dod"].lt(3) | d["dod"].isna()], ["not a tree", "only branches"], "score")
    # Right of the track the wind blows with the motion. Where five or more trees there point against it on average, somebody wrote down where the wind came from.
    q = d[d["use"].eq("score") & d["left_m"].lt(0)].groupby("tornado_id")["lean_deg"].agg(["size", lambda v: np.cos(np.radians(v)).mean()])
    d.loc[d["use"].eq("score") & d["tornado_id"].isin(q.index[(q["size"] >= 5) & (q.iloc[:, 1] < -0.4)]), "use"] = "perhaps reversed"
    # ---- damage
    g = m[m["di"].notna() & m["dod"].notna()].copy()
    g[["di", "dod"]] = g[["di", "dod"]].astype(int)
    g = g.merge(e[["di", "dod", "expected_mph", "lower_mph", "upper_mph"]], on=["di", "dod"])
    g["surveyor_mph"] = pd.to_numeric(g["windspeed"], errors="coerce").where(lambda v: v > 0)
    g["class"] = pd.to_numeric(g["efscale"].str.extract(r"^EF(\d)")[0], errors="coerce")
    edge = g.groupby("tornado_id")["left_m"].transform(lambda v: v.abs().max())
    g["use"] = np.select([g["class"].ge(g["rating"]), g["left_m"].abs().ge(edge)], ["set the rating", "set the width"], "score")
    # ---- stations
    near = passes(t, s).merge(t[["tornado_id", "begin_utc", "end_utc", "track_kind", "width_yd", "rating"]], on="tornado_id")
    minute, seen = minutes(near)
    a = near.merge(seen, on=["tornado_id", "station"]).merge(s, on="station")
    a["left_m"], a["half_width_m"] = (a["left_km"] * 1000).round(), (a["width_yd"] * 0.9144 / 2).round()
    a["distance_error_m"] = np.select([a["track_kind"].str.startswith("surveyed"), a["track_km"] < 5, a["track_km"] < 10, a["track_km"] < 20], [100, 200, 400, 650], 950)
    a["use"] = np.where(a["minutes_known"] >= 15, "score", "gaps")
    # ---- tornadoes: what a model may know
    n = lambda q: q[q["use"].eq("score")].groupby("tornado_id").size()
    keep = pd.DataFrame({"stations": n(a), "directions": n(d), "damage": n(g)}).fillna(0).astype(int)
    keep = keep.reindex(keep.index.union(a["tornado_id"].unique()), fill_value=0).rename_axis("tornado_id")
    keep = keep[keep.index.isin(a["tornado_id"]) | (keep["directions"] >= 5) | (keep["damage"] >= 20)]
    r = keep.join(t.set_index("tornado_id")).reset_index()
    length = np.array([local(q, *reversed(shapely.get_coordinates(q.centroid)[0])).length for q in r["line"]])
    move = length * 1000 / (r["duration_min"].astype(float) * 60)
    known = r["duration_min"].ge(3).fillna(False).to_numpy() & (length > 1) & move.between(2, 40).to_numpy()
    out = pd.DataFrame({"tornado_id": r["tornado_id"], "split": ["test" if int(x[4:]) * 2654435761 % 2 ** 32 < 2 ** 31 else "development" for x in r["tornado_id"]], "begin_utc": r["begin_utc"], "end_utc": r["end_utc"], "state": r["state"], "county": r["county"],
                        "track_wkt": r["wkt"], "track_kind": r["track_kind"], "length_km": length.round(3), "width_m": (r["width_yd"] * 0.9144).round(1), "forward_ms": move.round(2).where(known), "rating": r["rating"].astype("Int8"),
                        "gust_ms": np.round(r["wind_mph"].astype(float).fillna(pd.Series([TYPICAL[int(q)] if pd.notna(q) and q >= 0 else np.nan for q in r["rating"]])) * 0.44704, 2), "gust_from": np.where(r["wind_mph"].notna(), "survey", np.where(r["rating"].ge(0).fillna(False), "middle of the class", "")),
                        "stations": r["stations"], "directions": r["directions"], "damage": r["damage"]})
    ids = set(out["tornado_id"])
    where = lambda q: q[q["tornado_id"].isin(ids)]
    d = where(d)[["point_id", "tornado_id", "lat", "lon", "along_km", "left_m", "heading_deg", "toward_deg", "lean_deg", "di", "dod", "use"]]
    g = where(g)[["point_id", "tornado_id", "lat", "lon", "along_km", "left_m", "di", "dod", "expected_mph", "lower_mph", "upper_mph", "surveyor_mph", "class", "use"]]
    a = a[["tornado_id", "station", "name", "state", "lat", "lon", "left_m", "distance_error_m", "along_km", "heading_deg", "half_width_m", "closest_utc", "minutes_known", "gust_ms", "gust_minute", "gust_from_deg", "gust_before_after_ms", "pressure_dip_hpa", "dip_minute", "record_breaks_off", "use"]]
    minute = minute.merge(a[["tornado_id", "station"]], on=["tornado_id", "station"])
    (HOME / "data").mkdir(parents=True, exist_ok=True)
    for name, q in {"tornadoes": out, "stations": a, "minutes": minute, "directions": d, "damage": g, "scale": e}.items():
        q = q.copy()
        for c in q:
            if c in ("along_km", "heading_deg", "left_m"):
                q[c] = q[c].round(1 if c != "along_km" else 3)
            if str(q[c].dtype).startswith("datetime64"):
                q[c] = q[c].astype("datetime64[ms]")
        q.to_parquet(HOME / "data" / f"{name}.parquet", index=False, compression="snappy")
        print(f"{name:11s} {len(q):7d} rows {len(q.columns):3d} columns {(HOME / 'data' / f'{name}.parquet').stat().st_size / 1e6:6.2f} MB", q["use"].value_counts().to_dict() if "use" in q else "")
    print("split", out["split"].value_counts().to_dict(), "| with stations", int((out["stations"] > 0).sum()), "| directions", int((out["directions"] >= 5).sum()), "| damage", int((out["damage"] >= 20).sum()))



# ---- first results ---------------------------------------------------------------------------------------------------------------
def baseline():
    """Scores of the models that come with the benchmark -> baseline.json and VALIDATION.md"""
    from science import benchmark_score as S
    data = S.load(HOME / "data")
    made = {name: {} for name in S.MODELS}
    for name, model in S.MODELS.items():
        for half in ("development", "test"):
            made[name][half] = S.score(model, data, half)
    short = {n: {h: {k: {a: b for a, b in v.items() if k != "directions" or a != "single"} for k, v in r.items()} for h, r in q.items()} for n, q in made.items()}
    (HOME / "baseline.json").write_text(json.dumps({"version": VERSION, "scores": short}, indent=1))
    f, both = (lambda v, d=2: f"{v[0]:.{d}f} ({v[1]:.{d}f} to {v[2]:.{d}f})"), "test"
    first = next(iter(made.values()))[both]
    plain, own, more = (made[n][both] for n in ("straight wind", "website, modified Rankine", "Rankine, 60 deg inflow, decay 0.8"))

    def say(a, b, ratings):
        n, (m, lo, hi) = S.better(a, b, ratings)
        return f"{m:+.3f} (95%: {lo:+.3f} to {hi:+.3f}; {n} tornadoes)"
    T, D = data["tornadoes"], data["directions"]
    d = D[D["use"].eq("score")].merge(T[["tornado_id", "rating", "width_m"]], on="tornado_id")
    d["side"] = np.select([d["left_m"] < -0.1 * d["width_m"] / 2, d["left_m"] > 0.1 * d["width_m"] / 2], ["right", "left"], "middle")
    d["class"] = np.select([d["rating"].le(1).fillna(False), d["rating"].eq(2).fillna(False)], ["EF0 and EF1", "EF2"], "EF3 and more")

    def lean(v):
        z = np.exp(1j * np.radians(v)).mean()
        return f"{np.degrees(np.angle(z)):+.0f}\u00b0, {abs(z):.2f} ({len(v):,})"
    w = d.groupby(["class", "side"])["lean_deg"].apply(lean).unstack()[["right", "middle", "left"]]
    lines = ["# First results", "", f"Made by `python science/wind_benchmark.py baseline`, version {VERSION}. Every number can be made again with that command.", "",
             "## What the fallen trees say", "", "Mean direction of fall, in degrees to the left of the motion of the tornado, and how closely the directions agree (1: all the same, 0: no common direction). In brackets the number of trees.", "",
             "| | Right of the track | Middle | Left of the track |", "|---|---|---|---|", *[f"| {c} | " + " | ".join(r) + " |" for c, r in zip(w.index, w.to_numpy())], "",
             "On the right trees fell with the motion and inward. On the left the vortex works against the motion: in strong tornadoes trees there lean inward from the other side, with much scatter.", "",
             f"## Models on the test half", "", f"{first['directions']['tornadoes']} tornadoes with fallen trees, {first['damage']['tornadoes']} with damage points, {first['stations']['passes']} passes at instruments (both halves). In brackets the 95% interval, from tornadoes drawn again.", "",
             "**Directions of fallen trees.** Mean cosine of the error: 1 is perfect, 0 is no better than chance.", "", "| Model | All | EF0 and EF1 | EF2 | EF3 and more | Within 45\u00b0 |", "|---|---|---|---|---|---|",
             *[f"| {n} | " + " | ".join(f(q[both]["directions"][k]) for k in ("mean_cosine", "mean_cosine_ef0_ef1", "mean_cosine_ef2", "mean_cosine_ef3_up", "share_within_45_deg")) + " |" for n, q in made.items()], "",
             "**Instruments.** Difference between the model and the measured gust inside the damage path, in m/s.", "", "| Model | Mean difference | Mean distance | Too strong anywhere |", "|---|---|---|---|",
             *[f"| {n} | {f(q[both]['stations']['mean_difference_ms'], 1)} | {f(q[both]['stations']['mean_distance_ms'], 1)} | {f(q[both]['stations']['share_too_strong'])} |" for n, q in made.items()], "",
             f"The {first['stations']['inside_the_path']} passes one by one, for the model of the website (modified Rankine), in m/s. The range comes from moving the track 100 m to either side.", "", "| Instrument and day | Measured | Model | Range |", "|---|---|---|---|",
             *[f"| {p} | {a} | {b} | {c} to {e} |" for p, a, b, c, e in made["website, modified Rankine"][both]["stations"]["single"]], "",
             "**Damage.** Share of places where the strongest gust of the model lies between the lowest and the highest wind of the degree of damage.", "", "| Model | Inside | Too strong | Too weak |", "|---|---|---|---|",
             *[f"| {n} | " + " | ".join(f(q[both]["damage"][k]) for k in ("share_inside_limits", "share_too_strong", "share_too_weak")) + " |" for n, q in made.items()], "",
             "## What this means", "",
             f"- **No vortex here follows the fallen trees better than a plain wind along the track.** Tornado by tornado, the website's model differs from it by {say(own, plain, range(6))} in the cosine. For EF0 and EF1 it is {say(own, plain, (0, 1))}, for EF3 and more {say(own, plain, (3, 4, 5))}: with so few strong tornadoes that is undecided.",
             f"- **Trees ask for more inflow than 30\u00b0.** With 60\u00b0 and a faster decay the same model gains {say(more, own, range(6))}. That is little, but it is there on both halves.",
             "- **Too strong at many places of damage** is to be expected: a model gets one strength and the greatest width for the whole path, and a tornado has both only for a moment.",
             "- **Six passes are few.** Most of the other instruments stood outside the path, where the storm's own wind hides the vortex.", "",
             "One choice in the website's model is not independent of the third test: that the strongest gust runs along the recorded track was decided with 9,933 damage points of 168 tornadoes.", ""]
    (HOME / "VALIDATION.md").write_text("\n".join(lines), encoding="utf-8")
    print("\n".join(lines[6:46]))


def manifest():
    """Sources of the benchmark, for SOURCES.json."""
    import hashlib
    sha = lambda f: {"bytes": f.stat().st_size, "sha256": hashlib.sha256(f.read_bytes()).hexdigest(), "read": time.strftime("%Y-%m-%d", time.gmtime(f.stat().st_mtime))} if f.exists() else {}
    files = sorted((BASE / "minutes").glob("*.csv"))
    return [{"what": "Damage Assessment Toolkit, damage points", "who": "NOAA National Weather Service", "url": POINTS.rsplit("/", 1)[0], "license": "public domain", **sha(RAW / "dat_points.parquet")},
            {"what": "One-minute records of airport instruments (ASOS), originally NCEI data sets 6405 and 6406", "who": "Iowa Environmental Mesonet, Iowa State University", "url": MINUTES, "license": "public domain data of NOAA", "files": len(files), "bytes": sum(f.stat().st_size for f in files)},
            {"what": "Airport stations and the places of their instruments", "who": "NOAA National Centers for Environmental Information, Historical Observing Metadata Repository", "url": STATIONS, "license": "public domain", **sha(RAW / "asos" / "asos-stations.txt")},
            {"what": "A Recommendation for an Enhanced Fujita Scale (EF-Scale), Revision 2, 10 October 2006", "who": "Wind Science and Engineering Center, Texas Tech University", "url": SCALE, "license": "only the numbers and short names of the tables are used", **sha(RAW / "efscale" / "ef-ttu.pdf")},
            {"what": "Tracks, widths, ratings and times: database us-tornado of this repository", "who": "Natural Hazards Record", "url": "https://abidhasan17.github.io/Natural_Hazards/datasets/us-tornado/", "license": "see there"}]


if __name__ == "__main__":
    {"read": read, "make": make, "baseline": baseline}[sys.argv[1]]()
