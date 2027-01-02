"""
Every list of the site as one plain table -> data/csv/*.csv and data/csv/tables.json

    python pipeline/tables.py          # after all the others, a few seconds

One row for each event, units in the names of the columns, UTF-8, empty where nothing is known. Times are ISO, in UTC
unless the column says local. The last column of each row is the address of its page, which has the sources.
"""
import csv
import json
from datetime import datetime, timedelta

from common import DATA, ROOT

HOME = "https://abidhasan17.github.io/Natural_Hazards/#"
OUT = DATA / "csv"
CAUSE = {0: "", 1: "earthquake", 2: "probably an earthquake", 3: "earthquake and landslide", 4: "volcano and earthquake", 5: "volcano, earthquake and landslide", 6: "volcano", 7: "volcano and landslide", 8: "landslide", 9: "weather", 10: "explosion"}


class List:
    """One of data/*.json, a column at a time."""

    def __init__(self, name, start=1900):
        self.d = json.loads((DATA / f"{name}.json").read_text())
        self.n, t, self.t = self.d["n"], 0, []
        for q in self.d["t"]:
            t += q
            self.t.append(datetime(start, 1, 1) + timedelta(minutes=t))
        self.loose = dict(self.d.get("loose") or [])

    def few(self, key, by=1):
        """A column of which only some entries are stored: {index: value}."""
        c = self.d.get(key) or []
        return {i: round(v * by) for i, v in (c if c and isinstance(c[0], list) else zip(c[0::2], c[1::2]))}

    def deg(self, key):
        return ["" if v is None else v / 1000 for v in self.d[key]]

    def when(self, clock=True):
        """To the minute, or only as far as the date is known."""
        return [t.strftime({1: "%Y-%m", 2: "%Y"}.get(self.loose.get(i), "%Y-%m-%d %H:%M" if clock else "%Y-%m-%d")) if t.year >= 1000 else str(t.year) for i, t in enumerate(self.t)]

    def place(self, key="places"):
        return [self.d[key][k] for k in self.d["s"]]


# Words that pandas or R take for an empty field. NA, the code of the North Atlantic, is the famous one.
EMPTY = {"NA", "N/A", "n/a", "NaN", "nan", "NULL", "null", "None", "<NA>", "#N/A"}


def write(name, title, source, columns, note=""):
    """columns: [(name, meaning, values)], where values is a list, or a dictionary by row number."""
    n = len(next(v for _, _, v in columns if isinstance(v, list)))
    with open(OUT / f"{name}.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow([c for c, _, _ in columns])
        for i in range(n):
            row = ["" if x is None else x for x in ((v[i] if isinstance(v, list) else v.get(i, "")) for _, _, v in columns)]
            assert not EMPTY.intersection(x for x in row if isinstance(x, str)), (name, row)
            w.writerow(row)
    size = (OUT / f"{name}.csv").stat().st_size
    print(f"{name}.csv  {n} rows  {size / 1e6:.1f} MB")
    return {"file": f"{name}.csv", "title": title, "rows": n, "bytes": size, "source": source, "note": note, "columns": [[c, m] for c, m, _ in columns]}


BASIN = {"NA": "North Atlantic", "EP": "East Pacific", "WP": "West Pacific", "NI": "North Indian", "SI": "South Indian", "SP": "South Pacific", "SA": "South Atlantic"}


def hurricanes():
    d = json.loads((DATA / "storms.json").read_text())
    c = d["columns"]
    return write("hurricanes", "Tropical cyclones, worldwide", "IBTrACS v04r01, NOAA NCEI", [
        ("id", "number in IBTrACS", c["sid"]), ("name", "", [v or "" for v in c["name"]]), ("season", "year of the season; July to June in the southern hemisphere", c["season"]), ("basin", "in full, because Python and R read NA as empty", [BASIN[b] for b in c["basin"]]),
        ("start_utc", "first position", [v.replace("T", " ").replace("Z", "") for v in c["start"]]), ("days", "length of the track", c["days"]), ("max_wind_kt", "highest 1-minute wind", c["w"]), ("category", "Saffir-Simpson; 0 tropical storm, -1 weaker", c["cat"]),
        ("min_pressure_hpa", "", c["p"]), ("ace_1e4_kt2", "accumulated cyclone energy", c["ace"]), ("track_km", "", c["km"]), ("landfall_wind_kt", "strongest landfall", c["lf"]), ("page", "", [f"{HOME}storm-{s.lower()}" for s in c["sid"]])])


def tornadoes():
    import pandas as pd
    t = pd.read_parquet(ROOT / "datasets" / "us-tornado" / "data" / "tornadoes.parquet")           # in full precision
    named = {i: v for i, v in json.loads((DATA / "tornadoes.json").read_text())["name"].items()}
    plain = lambda c: [None if v is pd.NA or v != v else int(v) if float(v).is_integer() else float(v) for v in t[c]]
    text = lambda c: [None if v is None or v != v else v for v in t[c]]
    return write("tornadoes-us", "Tornadoes, United States", "NOAA Storm Prediction Center and Storm Events", [
        ("id", "permanent number", text("tornado_id")), ("begin_utc", "", [v.strftime("%Y-%m-%d %H:%M") for v in t["begin_utc"]]), ("begin_local_standard", "without daylight saving time", [v.strftime("%Y-%m-%d %H:%M") for v in t["begin_local_standard"]]), ("state", "where it began", text("state")), ("county", "", text("county")),
        ("rating", "F scale, from February 2007 EF scale; empty: not rated", plain("rating")), ("rating_status", "", text("rating_status")), ("begin_lat", "", plain("begin_lat")), ("begin_lon", "", plain("begin_lon")), ("end_lat", "empty: not recorded", plain("end_lat")), ("end_lon", "", plain("end_lon")),
        ("length_mi", "empty: not recorded", plain("length_mi")), ("width_yd", "mean width until 1994, greatest since; empty: not recorded", plain("width_yd")), ("minutes", "empty: not recorded", plain("duration_min")), ("deaths", "direct", plain("deaths_direct")), ("injuries", "direct", plain("injuries_direct")),
        ("damage_usd", "property, dollars of the year, as estimated soon after; since 1996; empty: no number, not zero", plain("damage_usd")), ("damage_low_usd", "lower limit; until 1995 the loss is a class", plain("damage_low_usd")), ("damage_high_usd", "upper limit", plain("damage_high_usd")), ("wind_mph", "estimated from damage, never measured", plain("wind_mph")),
        ("flags", "quality flags, see FLAGS.csv of the full dataset", text("flags")), ("name", "common name", {int(k): v for k, v in named.items()}), ("page", "", [f"{HOME}tornado-{w}" for w in t["website_id"]])],
        "From the integrated tornado database, which has more columns, the county pieces, tracks and texts.")


def canada():
    L = List("canada-tornadoes", 1950)
    d, dead, hurt, kmh = L.d, L.few("dead"), L.few("hurt"), L.few("kmh")
    slug = lambda i: str(i) if i > 0 else f"{-i // 10 ** 6}n{-i % 10 ** 6}"
    return write("tornadoes-canada", "Tornadoes, Canada", "Environment and Climate Change Canada, 1980 to 2009; Northern Tornadoes Project, since 2017", [
        ("id", "", [slug(i) for i in d["id"]]), ("begin_utc", "", L.when()), ("province", "", L.place("states")), ("place", "", d["name"]), ("rating", "F scale, from April 2013 EF scale; empty: not rated", ["" if c == "u" else c for c in d["r"]]), ("begin_lat", "", L.deg("a")), ("begin_lon", "", L.deg("o")),
        ("length_km", "", [round((v or 0) / 1000, 2) for v in d["l"]]), ("width_m", "", d["w"]), ("wind_kmh", "estimate of the survey", kmh), ("deaths", "", {i: dead.get(i, 0) for i in range(L.n)}), ("injuries", "", {i: hurt.get(i, 0) for i in range(L.n)}), ("page", "", [f"{HOME}canada-tornado-{slug(i)}" for i in d["id"]])],
        "No open record for 2010 to 2016. The rows since 2017 are licensed for non-commercial use only (CC BY-NC 4.0).")


def events():
    out = []
    zero = lambda L, k, by=1: {i: L.few(k, by).get(i, 0) for i in range(L.n)}
    L = List("storm-winds")
    out.append(write("storm-wind-days", "Thunderstorm wind, United States, by day", "NOAA Storm Prediction Center and Storm Events", [
        ("day", "from 12 UTC to 12 UTC of the next", L.when(False)), ("reports", "of damage or 58 mph and more", L.d["count"]), ("reports_75mph", "", L.d["strong"]), ("strongest_measured_mph", "since 2006", L.d["v"]), ("deaths", "", zero(L, "dead")), ("injuries", "", zero(L, "hurt")),
        ("damage_usd", "since 1996, dollars of the year", L.few("usd")), ("name", "", L.d["name"]), ("page", "", [f"{HOME}wind-{k}" for k in L.d["id"]])]))
    L = List("floods")
    out.append(write("floods-us", "Floods, United States", "NOAA Storm Events; insurance: FEMA", [
        ("id", "episode in Storm Events", L.d["id"]), ("begin_local", "standard time", L.when()), ("state", "", L.place()), ("name", "", L.d["name"]), ("lat", "", L.deg("a")), ("lon", "", L.deg("o")), ("deaths", "direct", zero(L, "dead")), ("injuries", "direct", zero(L, "hurt")), ("damage_usd", "property, dollars of the year", L.few("usd")),
        ("flood_insurance_usd", "paid in the same counties and days", L.few("ins")), ("page", "", [f"{HOME}flood-{k}" for k in L.d["id"]])], "Floods that killed someone, cost half a million dollars, or had 25 reports."))
    L = List("world-floods")
    d = L.d
    out.append(write("floods-world", "Floods, worldwide", "DFO Flood Observatory, University of Colorado", [
        ("id", "report number", d["id"]), ("begin", "", L.when(False)), ("country", "", L.place()), ("name", "", d["name"]), ("lat", "", L.deg("a")), ("lon", "", L.deg("o")), ("deaths", "", zero(L, "dead")), ("displaced", "people who left their homes", [None if v is None else round(v) for v in d["v"]]),
        ("area_km2", "land the flood reached", d["area"]), ("severity", "of the observatory: 1, 1.5 or 2", d["sev"]), ("cause", "", [d["causes"][k] for k in d["cause"]]), ("page", "", [f"{HOME}world-flood-{k}" for k in d["id"]])]))
    L = List("winter-storms")
    ice = ["ice" in str(k) for k in L.d["id"]]
    out.append(write("winter-storms", "Snow and ice storms, United States", "Regional Snowfall Index, NOAA NCEI; Storm Events", [
        ("id", "", L.d["id"]), ("begin", "", L.when(False)), ("kind", "", ["ice" if q else "snow" for q in ice]), ("name", "", L.d["name"]), ("category", "of the snowfall index, 0 to 5", ["" if q else k for q, k in zip(ice, L.d["k"])]), ("snowfall_index", "largest of the regions", L.d["v"]), ("deaths", "direct, since 1996", zero(L, "dead")),
        ("damage_usd", "since 1996, dollars of the year", L.few("usd")), ("page", "", [f"{HOME}snow-{k}" for k in L.d["id"]])]))
    L = List("wildfires")
    out.append(write("wildfires", "Large wildfires, United States", "National Interagency Fire Center; NOAA Storm Events", [
        ("id", "", L.d["id"]), ("begin_local", "as far as the date is known", L.when(False)), ("state", "where it began", L.place()), ("name", "", L.d["name"]), ("lat", "middle of the outline", L.deg("a")), ("lon", "", L.deg("o")), ("acres", "", [None if v is None else round(v) for v in L.d["v"]]),
        ("cause", "since 2014", [{"h": "people", "n": "nature"}.get(c, "") for c in L.d["cause"]]), ("deaths", "where on file", L.few("dead")), ("damage_usd", "where on file, dollars of the year", L.few("usd")), ("cost_of_fighting_usd", "since 2014", L.few("cost")), ("page", "", [f"{HOME}fire-{k}" for k in L.d["id"]])], "Fires of 1,000 acres or more."))
    L = List("earthquakes")
    out.append(write("earthquakes", "Earthquakes, worldwide", "USGS ComCat; deaths and damage: NOAA NCEI", [
        ("id", "event in ComCat; n: only in NOAA's database", L.d["id"]), ("time_utc", "", L.when()), ("place", "", L.d["name"]), ("country", "", L.place()), ("lat", "", L.deg("a")), ("lon", "", L.deg("o")), ("magnitude", "", L.d["v"]), ("depth_km", "", L.d["depth"]), ("deaths", "with those of its tsunami", L.few("dead")),
        ("damage_usd", "dollars of the year", L.few("usd")), ("page", "", [f"{HOME}quake-{k}" for k in L.d["id"]])], "Magnitude 6 and more, and smaller ones with deaths or damage."))
    L = List("tsunamis")
    out.append(write("tsunamis", "Tsunamis, worldwide", "Global Historical Tsunami Database, NOAA NCEI", [
        ("id", "", L.d["id"]), ("time_utc", "", L.when()), ("source", "where it began", L.d["name"]), ("country", "", L.place()), ("lat", "", L.deg("a")), ("lon", "", L.deg("o")), ("highest_water_m", "above sea level on any shore", L.d["v"]), ("cause", "", [CAUSE.get(c, "") for c in L.d["cause"]]), ("deaths", "", L.few("dead")),
        ("damage_usd", "dollars of the year", L.few("usd")), ("page", "", [f"{HOME}tsunami-{k}" for k in L.d["id"]])], "Since 1700, those that NOAA calls probable or definite."))
    L = List("eruptions")
    out.append(write("eruptions", "Volcanic eruptions, worldwide", "Global Volcanism Program, Smithsonian Institution; deaths: NOAA NCEI", [
        ("id", "eruption number; n: only in NOAA's database", L.d["id"]), ("begin", "as far as the date is known", L.when(False)), ("volcano", "", [L.d["volcanoes"][k][1] for k in L.d["vn"]]), ("volcano_number", "", [L.d["volcanoes"][k][0] for k in L.d["vn"]]), ("country", "", L.place()), ("lat", "", L.deg("a")), ("lon", "", L.deg("o")),
        ("vei", "Volcanic Explosivity Index", [None if v is None else int(v) for v in L.d["v"]]), ("deaths", "", L.few("dead")), ("damage_usd", "dollars of the year", L.few("usd")), ("page", "", [f"{HOME}eruption-{k}" for k in L.d["id"]])], "Confirmed eruptions since 1700."))
    return out


def main():
    OUT.mkdir(exist_ok=True)
    (OUT / "tables.json").write_text(json.dumps([hurricanes(), tornadoes(), canada(), *events()], ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
