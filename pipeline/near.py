"""
What the report for an address needs beside the lists of the site -> data/near/{gusts,runups,counties}.json

    python pipeline/near.py

gusts      measured gusts of thunderstorms, 50 knots and more, since 2006 (datasets/us-thunderstorm-wind), one entry for each report
runups     heights of tsunamis at single places (NCEI/WDS Global Historical Tsunami Database), for the tsunamis of the site
counties   on how many days, and in how many years, each American county had each of twelve hazards, 1996 to 2025 (datasets/compound)
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "pipeline")]
from common import DATA, RAW, write_json                                                      # noqa: E402

OUT = DATA / "near"
steps = lambda v: np.diff(np.r_[0, v]).astype(int).tolist()


def gusts():
    d = pd.read_parquet(ROOT / "datasets" / "us-thunderstorm-wind" / "data" / "reports.parquet", columns=["begin_utc", "lat", "lon", "speed_kt", "speed_kind", "repeats", "flags", "reporter", "tornado_km", "cyclone_id"])
    d = d[d["speed_kind"].eq("measured gust") & d["speed_kt"].ge(50) & d["begin_utc"].ge("2006-01-01") & ~d["repeats"] & d["lat"].notna()]
    d = d[~d["flags"].str.contains(r"\bV4\b")].sort_values(["begin_utc", "lat", "lon"])              # more than 100 knots that nobody has looked at: left out
    day = (d["begin_utc"] - pd.Timestamp("2006-01-01")).dt.total_seconds().to_numpy() // 60
    near = np.select([d["tornado_km"].le(5), d["cyclone_id"].ne("")], ["t", "c"], "-")
    write_json(OUT / "gusts.json", {"source": "NOAA SPC and NCEI Storm Events, measured gusts of 50 knots and more, dataset us-thunderstorm-wind", "first": 2006, "through": f"{d['begin_utc'].max():%Y-%m-%d}", "t": steps(day), "a": steps((d["lat"] * 100).round()), "o": steps((d["lon"] * 100).round()), "v": d["speed_kt"].round().astype(int).tolist(), "near": "".join(near)})
    return len(d)


def runups():
    r = json.loads((RAW / "hazel_runups.json").read_text())
    at = {k: i for i, k in enumerate(json.loads((DATA / "tsunamis.json").read_text())["id"])}
    d = pd.DataFrame([x for x in (r if isinstance(r, list) else r["items"]) if x.get("runupHt") and x["tsunamiEventId"] in at and x.get("doubtful") == "n" and x.get("latitude") is not None])
    d["i"] = d["tsunamiEventId"].map(at)
    d = d.sort_values(["i", "latitude", "longitude"])
    # the strongest entry of each place and tsunami: many places have several marks
    d["a"], d["o"] = (d["latitude"] * 100).round().astype(int), (d["longitude"] * 100).round().astype(int)
    d = d.sort_values("runupHt", ascending=False, kind="stable").drop_duplicates(["i", "a", "o"]).sort_values(["i", "a", "o"])
    place = d["locationName"].fillna("").str.strip().str.title().str.replace(r",? ([A-Z][a-z])$", lambda m: ", " + m[1].upper(), regex=True)
    names = {n: k for k, n in enumerate(sorted(set(place)))}
    write_json(OUT / "runups.json", {"source": "NCEI/WDS Global Historical Tsunami Database, runups", "i": steps(d["i"]), "a": steps(d["a"]), "o": steps(d["o"]), "m": (d["runupHt"] * 100).round().astype(int).tolist(), "gauge": "".join(np.where(d["typeMeasurementId"].eq(2), "g", "-")), "p": place.map(names).tolist(), "names": list(names)})
    return len(d)


def counties():
    from datetime import date
    h = ["tornado", "thunderstorm wind", "large hail", "flash flood", "flood", "high wind", "tropical cyclone", "coastal flood", "ice storm", "snow storm", "wildfire", "heat"]
    t = pd.read_parquet(ROOT / "datasets" / "compound" / "data" / "county_days.parquet")
    year = (pd.Timestamp(date(1996, 1, 1)) + pd.to_timedelta(t["day"], unit="D")).dt.year
    bits, out = t["hazards"].to_numpy(), {}
    codes = np.sort(t["fips"].unique())
    days = np.column_stack([t["fips"][(bits >> k & 1) == 1].value_counts().reindex(codes, fill_value=0) for k in range(len(h))])
    years = np.column_stack([pd.DataFrame({"f": t["fips"], "y": year})[(bits >> k & 1) == 1].drop_duplicates()["f"].value_counts().reindex(codes, fill_value=0) for k in range(len(h))])
    write_json(OUT / "counties.json", {"source": "NOAA NCEI Storm Events, dataset compound", "first": 1996, "last": 2025, "hazards": h, "fips": steps(codes), "days": days.ravel().tolist(), "years": years.ravel().tolist()})
    return len(codes)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    print(gusts(), "gusts,", runups(), "heights of tsunamis,", counties(), "counties")
    for p in sorted(OUT.glob("*.json")):
        print(p.name, f"{p.stat().st_size / 1e3:.0f} kB")
