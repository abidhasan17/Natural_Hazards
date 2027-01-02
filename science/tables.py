"""
One compact table for each hazard, with the same names for the same things -> datasets/tables/*.parquet and datasets/catalog.json

    python science/tables.py          # after all others, about 15 seconds

The Research Workbench reads these files, and so do the scripts it writes. They are small versions: the full-precision databases
of tornadoes and thunderstorm winds are in datasets/us-tornado and datasets/us-thunderstorm-wind.

The catalog says for every column what it means, its unit, and how the number came about: measured, estimated, inferred from
damage, computed, assigned or counted. It also has what makes old and new years hard to compare, with the source that says so.
"""
import hashlib
import json
import struct
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "pipeline")]
from common import DATA                                                                    # noqa: E402

OUT = ROOT / "datasets" / "tables"
SITE = "https://abidhasan17.github.io/Natural_Hazards/"
# When a table changes, its version does. Name.version.parquet would keep old scripts running, but doubles the size; the scripts
# check the hash instead and say so when the file is a newer one.
VERSION = "2027.01.2"
PRICES = "2024"                                                     # the same year as in the losses on the pages
DAMAGE = "property damage in dollars of the year, NOAA's estimate soon after; empty: no number, which is not zero"


def number(name, label, unit="", what="", note="", **more):
    """A column of numbers. what: how the number came about. log: shown on a logarithmic axis. bins: limits of classes."""
    return {"name": name, "label": label, "unit": unit, "kind": "number", "what": what, "note": note, **more}


def words(name, label, note="", **more):
    return {"name": name, "label": label, "kind": "text", "note": note, **more}


DEATHS, HURT = number("deaths", "Deaths", "people", "counted", "direct deaths", log=True, loss=True), number("injuries", "Injuries", "people", "counted", "direct injuries", log=True, loss=True)
USD = number("damage_usd", "Damage", "US$", "estimated", DAMAGE, log=True, loss=True)
POSITION = [number("lat", "Latitude", "°", "", "degrees north"), number("lon", "Longitude", "°", "", "degrees east, so negative in America")]
FLAGS = words("flags", "Quality flags", "codes, separated by blanks")
PAGE = words("page", "Page", "the address of its page is the site, #, the prefix of the catalog and this")


# ---- United States, from the two databases -----------------------------------------------------------------------------------
def us_tornado():
    d = pd.read_parquet(ROOT / "datasets" / "us-tornado" / "data" / "tornadoes.parquet")
    named = {int(i): v for i, v in json.loads((DATA / "tornadoes.json").read_text())["name"].items()}
    minutes, miles = d["duration_min"].astype("float64"), d["length_mi"].astype("float64")
    t = pd.DataFrame({
        "id": d["tornado_id"], "time_utc": d["begin_utc"], "utc_offset_h": d["utc_offset_standard_h"].astype("Int8"), "state": d["state"], "county": d["county"], "county_fips": d["county_fips"].astype("Int32"),
        "lat": d["begin_lat"], "lon": d["begin_lon"], "end_lat": d["end_lat"], "end_lon": d["end_lon"], "rating": d["rating"].astype("Int8"), "rating_status": d["rating_status"], "wind_mph": d["wind_mph"].astype("Int16"),
        "length_mi": miles, "width_yd": d["width_yd"].astype("float64"), "width_kind": d["width_kind"].where(d["width_yd"].notna(), ""), "duration_min": minutes, "forward_mph": (miles / minutes * 60).where((minutes >= 5) & (miles > 0)).round(1),
        "track_kind": d["track_kind"], "deaths": d["deaths_direct"].astype("Int16"), "injuries": d["injuries_direct"].astype("Int32"), "damage_usd": d["damage_usd"], "name": pd.Series(d.index.map(lambda i: named.get(i, "")), index=d.index), "flags": d["flags"], "page": d["website_id"]})
    return t, {
        "title": "Tornadoes, United States", "hazard": "tornadoes", "pair": ["rating", "length_mi"], "one": "tornado", "many": "tornadoes", "region": "United States", "time": "time_utc", "place": "state", "county": "county_fips", "intensity": "rating", "page": "tornado-",
        "full": "datasets/us-tornado/", "version": "0.9.0", "license": "Sources in the public domain; license of the compilation not decided yet", "last": 2025,
        "sources": ["NOAA Storm Prediction Center, Severe Weather Database, tornadoes 1950 to 2025", "NOAA NCEI, Storm Events Database", "National Weather Service, Damage Assessment Toolkit"],
        "start": {"from": 1995, "to": 2025, "where": [{"column": "rating", "min": 1}]},
        "columns": [words("id", "Number", "permanent"), {"name": "time_utc", "label": "Begin", "kind": "time", "note": "UTC"}, number("utc_offset_h", "Standard time", "h", "", "hours from UTC, without daylight saving time"), words("state", "State", "where it began"), words("county", "County", "where it began"),
                    number("county_fips", "County code", "", "", "FIPS"), *POSITION, number("end_lat", "End, latitude", "°", "", "empty: not recorded"), number("end_lon", "End, longitude", "°", "", "empty: not recorded"),
                    number("rating", "F/EF rating", "", "inferred from damage", "F scale, from February 2007 EF scale; empty: not rated. A rating is the wind read from damage, so a tornado over open land gets a low one or none", classes=[0, 1, 2, 3, 4, 5], classname="F/EF"),
                    words("rating_status", "How it was rated", "assigned by the office, estimated in 2016 from length and damage, or the highest along the path"), number("wind_mph", "Strongest wind", "mph", "inferred from damage", "3-second gust estimated in the survey, since 2007; empty where no survey names one", wind=True),
                    number("length_mi", "Path length", "mi", "estimated or surveyed", "empty: not recorded", log=True), number("width_yd", "Path width", "yd", "estimated or surveyed", "mean width until 1994, greatest width since 1995; empty: not recorded", log=True), words("width_kind", "Kind of width", "mean or greatest"),
                    number("duration_min", "Duration", "min", "estimated", "from begin and end as listed, to the minute; empty: no end on record", log=True), number("forward_mph", "Forward speed", "mph", "computed", "path length over duration, only for 5 minutes or more. Times are rounded and often read from radar, so single values are rough", wind=True),
                    words("track_kind", "Track", "how the path is known"), DEATHS, HURT, {**USD, "note": DAMAGE + ". Before 1996 the source has only classes, see damage_low_usd and damage_high_usd of the full database"}, words("name", "Common name"), FLAGS, PAGE],
        "breaks": [[1953, "Before 1953 many tornadoes are missing", "10.1175/JAMC-D-13-0235.1"], [1974, "Ratings of 1953 to 1973 were made later and are too high", "10.1175/JAMC-D-13-0235.1"], [1995, "Width: the greatest instead of the mean; the 1990s also brought the Doppler radars", "10.1175/JAMC-D-13-0235.1"], [2007, "EF scale instead of the F scale", ""]],
        "limits": ["A list of tornadoes that somebody saw or found traces of. More people, phones and radars find more weak ones, so more reports do not mean more tornadoes; F/EF1 and stronger is steadier.", "Ratings are winds read from damage, not measured, and too low where there was little to hit.", "2026 is not complete."]}


def us_wind():
    d = pd.read_parquet(ROOT / "datasets" / "us-thunderstorm-wind" / "data" / "reports.parquet")
    t = pd.DataFrame({
        "id": d["report_id"], "time_utc": d["begin_utc"], "utc_offset_h": d["utc_offset_standard_h"].astype("Int8"), "state": d["state"], "county": d["county"], "county_fips": d["county_fips"].astype("Int32"), "lat": d["lat"].round(4), "lon": d["lon"].round(4),
        "speed_kt": d["speed_kt"].round(1), "speed_kind": d["speed_kind"], "reporter": d["reporter_group"], "deaths": d["deaths_direct"].astype("Int16"), "injuries": d["injuries_direct"].astype("Int16"), "damage_usd": d["damage_usd"],
        "tornado_km": d["tornado_km"].round(1), "cyclone": d["cyclone"], "flags": d["flags"], "page": d["website_day"]})
    return t, {
        "title": "Thunderstorm wind reports, United States", "hazard": "storm-winds", "pair": ["speed_kt", "damage_usd"], "one": "report", "many": "reports", "region": "United States", "time": "time_utc", "place": "state", "county": "county_fips", "intensity": "speed_kt", "page": "wind-",
        "full": "datasets/us-thunderstorm-wind/", "version": "0.9.0", "license": "Sources in the public domain; license of the compilation not decided yet", "last": 2025,
        "sources": ["NOAA Storm Prediction Center, Severe Weather Database, wind 1955 to 2025", "NOAA NCEI, Storm Events Database"],
        "start": {"from": 2006, "to": 2025, "where": [{"column": "speed_kind", "in": ["measured gust"]}, {"column": "speed_kt", "min": 50}]},
        "columns": [words("id", "Number", "se: event of Storm Events; spc: year and number of the SPC list"), {"name": "time_utc", "label": "Time", "kind": "time", "note": "UTC"}, number("utc_offset_h", "Standard time", "h", "", "hours from UTC, without daylight saving time"), words("state", "State"), words("county", "County"),
                    number("county_fips", "County code", "", "", "FIPS"), *POSITION, number("speed_kt", "Wind speed", "kt", "measured or estimated, see its kind", "empty: the report has no speed, only damage. 50 and 52 knots are often entered by default for damage", wind=True),
                    words("speed_kind", "Kind of speed", "measured by an instrument or estimated; not stated for most of the years before 2000"), words("reporter", "Who reported"), DEATHS, HURT, USD,
                    number("tornado_km", "Distance to a tornado", "km", "computed", "to the track of a tornado that was on the ground within 15 minutes; empty: none within 10 km"), words("cyclone", "Tropical cyclone", "one with its center within 500 km at that time"), FLAGS, {**PAGE, "note": "the day, from 12 to 12 UTC"}],
        "breaks": [[1996, "Reports of 1993 to 1995 have no positions in Storm Events, and some are missing", ""], [2006, "The list begins to say which gusts were measured", "10.1175/JAMC-D-17-0306.1"]],
        "limits": ["Reports, not a wind record: their number has grown enormously since the 1950s, much of it to verify warnings (Doswell and others 2005), and it follows where people live.", "People overestimate wind (Edwards and others 2018). Use measured gusts for anything about wind speeds.", "Measured gusts come from instruments of many kinds and heights, not all 10 m above open ground.", "Not suited for design wind speeds: reports begin at 50 knots or at damage, and a station is not read every time."]}


# ---- the other lists of the website ---------------------------------------------------------------------------------------------
def dated(text):
    """'1910', '1929-07', '1985-01-01' or with a clock -> the time (or the first moment of it), and how precisely it is known."""
    s = text.astype(str)
    n = s.str.len()
    kind = np.select([n <= 4, n <= 7, n <= 10], ["year", "month", "day"], "minute")
    return pd.to_datetime(s.where(n > 7, s + np.where(n <= 4, "-01-01", "-01")), format="mixed"), kind


def listed(name):
    return pd.read_csv(DATA / "csv" / f"{name}.csv", keep_default_na=False, na_values=[""], low_memory=False)


def page_of(d, prefix):
    return d["page"].str.replace(f"{SITE}#{prefix}", "", regex=False)


def cyclones():
    d, raw = listed("hurricanes"), (DATA / "tracks.bin").read_bytes()
    n, points = struct.unpack("<II", raw[:8])
    first = np.frombuffer(raw, "<u4", n + 1, 8)
    at = 8 + 4 * (n + 1)
    lat, lon = (np.frombuffer(raw, "<i2", points, at + 2 * points * k) / 100 for k in (0, 1))
    wind = np.frombuffer(raw, "u1", points, at + 6 * points).astype(float)
    wind[wind == 255] = -1
    top = [a + int(np.argmax(wind[a:b])) for a, b in zip(first[:-1], first[1:])]
    assert n == len(d)
    t = pd.DataFrame({"id": d["id"], "time_utc": pd.to_datetime(d["start_utc"]), "name": d["name"].fillna(""), "season": d["season"].astype("Int16"), "basin": d["basin"], "lat": lat[top], "lon": lon[top], "max_wind_kt": d["max_wind_kt"].astype("Int16"), "category": d["category"].astype("Int8"),
                      "min_pressure_hpa": d["min_pressure_hpa"].astype("Int16"), "days": d["days"], "track_km": d["track_km"].astype("Int32"), "ace": d["ace_1e4_kt2"], "landfall_kt": d["landfall_wind_kt"].astype("Int16"), "page": page_of(d, "storm-")})
    return t, {
        "title": "Tropical cyclones, worldwide", "hazard": "hurricanes", "pair": ["max_wind_kt", "min_pressure_hpa"], "one": "storm", "many": "storms", "region": "World", "time": "time_utc", "place": "basin", "intensity": "max_wind_kt", "page": "storm-", "version": VERSION, "license": "Public", "last": 2026, "season": "season",
        "sources": ["IBTrACS v04r01, NOAA NCEI, doi:10.25921/82ty-9e16"], "start": {"from": 1980, "to": 2025, "where": [{"column": "max_wind_kt", "min": 64}]},
        "columns": [words("id", "Number", "in IBTrACS"), {"name": "time_utc", "label": "First position", "kind": "time", "note": "UTC"}, words("name", "Name"), number("season", "Season", "", "", "July to June in the southern hemisphere, named after the later year"), words("basin", "Basin"), *[{**p, "note": "where its wind was strongest"} for p in POSITION],
                    number("max_wind_kt", "Highest wind", "kt", "estimated (best track)", "1-minute mean at 10 m; empty: not known", wind=True), number("category", "Category", "", "computed", "Saffir-Simpson; 0 tropical storm, -1 weaker", classes=[-1, 0, 1, 2, 3, 4, 5], classname=""), number("min_pressure_hpa", "Lowest pressure", "hPa", "estimated or measured", "empty: not known"),
                    number("days", "Length of the track", "days", "computed"), number("track_km", "Way", "km", "computed"), number("ace", "Accumulated cyclone energy", "10⁴ kt²", "computed", log=True), number("landfall_kt", "Strongest landfall", "kt", "estimated (best track)", "empty: none, or not known", wind=True), PAGE],
        "breaks": [[1966, "Satellites begin to see storms far from ships and coasts", ""], [1980, "From here on counts of all basins are usually compared", ""]],
        "limits": ["Before aircraft and satellites, storms that met no ship or coast are missing, and peak winds are too low.", "Winds are estimates of analysts, mostly from satellite pictures, rounded to 5 knots.", "The point on the map is the place of the strongest wind, not the whole track."]}


def landfalls():
    rows = []
    for path in sorted((DATA / "seasons").glob("*.json")):
        for s in json.loads(path.read_text())["storms"]:
            for f in s["landfalls"]:
                rows.append({"id": f"{s['sid']}-{len(rows)}", "time_utc": pd.Timestamp(s["t0"]).tz_localize(None) + pd.Timedelta(hours=f["t"]), "name": s.get("name") or "", "basin": s["basin"], "place": f["place"], "lat": f["lat"], "lon": f["lon"], "wind_kt": f["w"], "pressure_hpa": f.get("p"), "by": f["by"], "page": s["sid"].lower()})
    t = pd.DataFrame(rows)
    names = {"NA": "North Atlantic", "EP": "East Pacific", "WP": "West Pacific", "NI": "North Indian", "SI": "South Indian", "SP": "South Pacific", "SA": "South Atlantic"}
    count = t.groupby("page").cumcount() + 1
    t["id"], t["basin"] = t["page"].str.upper() + "-" + count.astype(str), t["basin"].map(names)
    t["time_utc"] = t["time_utc"].dt.round("min")
    t["wind_kt"], t["pressure_hpa"] = t["wind_kt"].astype("Int16"), pd.to_numeric(t["pressure_hpa"]).astype("Int16")
    t = t.sort_values("time_utc", kind="stable").reset_index(drop=True)
    return t, {
        "title": "Landfalls of tropical cyclones, worldwide", "hazard": "hurricanes", "pair": ["wind_kt", "pressure_hpa"], "one": "landfall", "many": "landfalls", "region": "World", "time": "time_utc", "place": "place", "intensity": "wind_kt", "page": "storm-", "version": VERSION, "license": "Public", "last": 2025,
        "sources": ["IBTrACS v04r01, NOAA NCEI, doi:10.25921/82ty-9e16"], "start": {"from": 1980, "to": 2025, "where": [{"column": "wind_kt", "min": 64}]},
        "columns": [words("id", "Number", "storm and order of the landfall"), {"name": "time_utc", "label": "Time", "kind": "time", "note": "UTC"}, words("name", "Name"), words("basin", "Basin"), words("place", "State or country"), *POSITION, number("wind_kt", "Wind at landfall", "kt", "estimated (best track)", "1-minute mean at 10 m, interpolated between positions where the best track marks no landfall", wind=True),
                    number("pressure_hpa", "Pressure at landfall", "hPa", "estimated or measured", "empty: not known"), words("by", "Found by", "marked in the best track, or computed here from the track and the coast"), PAGE],
        "breaks": [[1966, "Satellites begin to see storms far from ships and coasts", ""]],
        "limits": ["The U.S. best track marks landfalls in the United States for nearly every year, in other countries only for 1951 to 1965 and since 1991. All others are computed here.", "A storm can have several landfalls, and each counts.", "The wind is the storm's strongest at that time, not the wind at that point of the coast."]}


def simple(name, title, hazard, prefix, region, time, place, intensity, columns, info, rename=None, local=False):
    """A list whose CSV already has all columns: dates with their precision, then the columns by name."""
    d = listed(name)
    when, precision = dated(d[time])
    d = d.assign(**{("time_local" if local else "time_utc"): when, "time_precision": precision, "page": page_of(d, prefix)}).rename(columns=rename or {})
    made = []
    for c in columns:
        v = d[c["name"]]
        if c["kind"] == "number":
            v = pd.to_numeric(v)
            if c["note"].startswith("empty: not recorded"):                 # 0 stands for "nobody wrote it down" in these lists
                v = v.where(v > 0)
            whole = v.dropna()
            v = v.astype("Int64" if len(whole) and whole.abs().max() > 2e9 else "Int32") if len(whole) and (whole % 1 == 0).all() and not c.get("real") else v.astype("float64")
        elif c["kind"] == "text":
            v = v.fillna("").astype(str)
        made.append(v.rename(c["name"]))
    return pd.concat(made, axis=1), {"title": title, "hazard": hazard, "region": region, "time": "time_local" if local else "time_utc", "place": place, "intensity": intensity, "page": prefix, "version": VERSION, "columns": columns, **info}


KNOWN = words("time_precision", "Date known to", "minute, day, month or year")
LOCAL = {"name": "time_local", "label": "Begin", "kind": "time", "note": "local standard time"}
UTC = {"name": "time_utc", "label": "Time", "kind": "time", "note": "UTC"}


def others():
    yield "us-floods", simple("floods-us", "Floods, United States", "floods", "flood-", "United States", "begin_local", "state", "damage_usd", [
        words("id", "Number", "episode in Storm Events"), LOCAL, KNOWN, words("state", "State"), words("name", "Where"), *POSITION, DEATHS, HURT, USD, number("insurance_usd", "Flood insurance paid", "US$", "counted", "by the National Flood Insurance Program in the same counties and days; empty: none found", log=True, loss=True), PAGE],
        {"pair": ["damage_usd", "insurance_usd"], "one": "flood", "many": "floods", "license": "Public domain sources", "last": 2025, "sources": ["NOAA NCEI, Storm Events Database", "FEMA, OpenFEMA Dataset: FIMA NFIP Redacted Claims"], "start": {"from": 1996, "to": 2025, "where": []}, "breaks": [[2007, "Floods have exact positions from here on", ""]],
         "limits": ["Only floods that killed someone, cost half a million dollars, or had 25 reports.", "One entry is the report of one weather office: a large storm appears once for each.", "Damage is a quick estimate and often far below the final cost."]}, {"flood_insurance_usd": "insurance_usd"}, True)
    yield "world-floods", simple("floods-world", "Floods, worldwide", "floods", "world-flood-", "World", "begin", "country", "displaced", [
        words("id", "Number", "of the observatory"), UTC, words("country", "Country"), words("name", "Name"), *POSITION, {**DEATHS, "note": "as in the news of the time"}, number("displaced", "People displaced", "people", "estimated", "as in the news of the time", log=True, loss=True), number("area_km2", "Area", "km²", "estimated", "inside which flooding was reported, not the water itself", log=True),
        number("severity", "Severity", "", "assigned", "1, 1.5 or 2, by the observatory", classes=[1, 1.5, 2], classname="", real=True), words("cause", "Cause"), PAGE],
        {"pair": ["area_km2", "displaced"], "one": "flood", "many": "floods", "license": "See the observatory: free for research and education with citation", "last": 2023, "sources": ["DFO Flood Observatory, University of Colorado: Global Flood Records 0.9.0"], "start": {"from": 1985, "to": 2023, "where": []}, "breaks": [],
         "limits": ["Made from news reports. How many floods a year has depends on what the news wrote: do not read a trend from it.", "Deaths and people displaced are early numbers."]})
    yield "us-winter-storms", simple("winter-storms", "Snow and ice storms, United States", "winter-storms", "snow-", "United States", "begin", "kind", "snowfall_index", [
        words("id", "Number"), {**LOCAL, "note": "day"}, words("kind", "Kind", "snow, or ice"), words("name", "Name"), number("category", "Category", "", "computed", "Regional Snowfall Index, 0 to 5; empty for ice storms", classes=[0, 1, 2, 3, 4, 5], classname=""), number("snowfall_index", "Snowfall index", "", "computed", "from snow depth, area and people, the largest of the regions; empty for ice storms", log=True, real=True), DEATHS, USD, PAGE],
        {"pair": ["snowfall_index", "damage_usd"], "one": "storm", "many": "storms", "license": "Public domain sources", "last": 2025, "sources": ["NOAA NCEI, Regional Snowfall Index", "NOAA NCEI, Storm Events Database"], "start": {"from": 1950, "to": 2025, "where": [{"column": "kind", "in": ["snow"]}]}, "breaks": [[1996, "Ice storms, deaths and damage begin with Storm Events", ""]],
         "limits": ["Snowstorms east of the Rocky Mountains only, by NOAA's index.", "The index counts people under the snow, so it grows with the population."]}, None, True)
    yield "us-wildfires", simple("wildfires", "Large wildfires, United States", "wildfires", "fire-", "United States", "begin_local", "state", "acres", [
        words("id", "Number"), LOCAL, KNOWN, words("state", "State"), words("name", "Name"), *[{**p, "note": "middle of the outline"} for p in POSITION], number("acres", "Burned area", "acres", "measured or estimated", "from the outline, since 2014 also from the incident list", log=True), words("cause", "Cause", "people or nature; empty: not known"), {**DEATHS, "note": "empty: nothing on file"}, {**USD, "note": "empty: nothing on file"},
        number("fighting_usd", "Cost of fighting", "US$", "estimated", "last estimate in the incident list", log=True, loss=True), PAGE],
        {"pair": ["acres", "fighting_usd"], "one": "fire", "many": "fires", "license": "Public domain sources", "last": 2025, "sources": ["National Interagency Fire Center", "NOAA NCEI, Storm Events Database"], "start": {"from": 1984, "to": 2025, "where": []}, "breaks": [[1984, "Before the 1980s many fires are missing", ""], [2014, "Size, cause and day of discovery from the incident list", ""]],
         "limits": ["Fires of 1,000 acres or more.", "Before the 1980s many fires are missing, and about half of all entries have no date beyond the year."]}, {"cost_of_fighting_usd": "fighting_usd"}, True)
    yield "earthquakes", simple("earthquakes", "Earthquakes, worldwide", "earthquakes", "quake-", "World", "time_utc", "country", "magnitude", [
        words("id", "Number", "in ComCat; n: only in NOAA's database"), UTC, KNOWN, words("country", "Country", "empty: at sea"), words("name", "Where"), *POSITION, number("magnitude", "Magnitude", "", "measured", "before the 1960s often a later estimate", real=True), number("depth_km", "Depth", "km", "measured", "empty: not known", real=True), {**DEATHS, "note": "with those of its tsunami; empty: nothing on file"}, USD, PAGE],
        {"pair": ["magnitude", "deaths"], "one": "earthquake", "many": "earthquakes", "license": "Public domain sources", "last": 2026, "sources": ["U.S. Geological Survey, ANSS Comprehensive Catalog", "NOAA NCEI, Global Significant Earthquake Database"], "start": {"from": 1965, "to": 2025, "where": [{"column": "magnitude", "min": 6.5}]}, "breaks": [],
         "limits": ["Magnitude 6 and more, and smaller ones only if they did harm.", "Around 1900 few stations recorded, so most earthquakes near magnitude 6 are missing."]}, {"place": "name"})
    yield "tsunamis", simple("tsunamis", "Tsunamis, worldwide", "tsunamis", "tsunami-", "World", "time_utc", "country", "height_m", [
        words("id", "Number"), UTC, KNOWN, words("country", "Country", "where it began"), words("name", "Where it began"), *POSITION, number("height_m", "Highest water", "m", "measured or reported", "above sea level on any shore; empty: not known", log=True, real=True), words("cause", "Cause"), {**DEATHS, "note": "empty: nothing on file"}, USD, PAGE],
        {"pair": ["height_m", "deaths"], "one": "tsunami", "many": "tsunamis", "license": "Public domain sources", "last": 2025, "sources": ["NOAA NCEI, Global Historical Tsunami Database"], "start": {"from": 1965, "to": 2025, "where": [{"column": "height_m", "min": 1}]}, "breaks": [],
         "limits": ["Events since 1700 that NOAA calls probable or definite.", "Heights come from surveys, tide gauges and eyewitnesses and are not all measured the same way.", "Small waves are found by instruments, so their number grows with the instruments."]}, {"source": "name", "highest_water_m": "height_m"})
    yield "eruptions", simple("eruptions", "Volcanic eruptions, worldwide", "eruptions", "eruption-", "World", "begin", "country", "vei", [
        words("id", "Number", "of the Smithsonian; n: only in NOAA's database"), UTC, KNOWN, words("country", "Country"), words("volcano", "Volcano"), *POSITION, number("vei", "Explosivity index", "", "assigned", "VEI, 0 to 8, from deposits and accounts; empty: not known", classes=[0, 1, 2, 3, 4, 5, 6, 7], classname="VEI "), {**DEATHS, "note": "empty: nothing on file"}, USD, PAGE],
        {"pair": ["vei", "deaths"], "one": "eruption", "many": "eruptions", "license": "Open with citation", "last": 2025, "sources": ["Smithsonian Institution, Global Volcanism Program: Volcanoes of the World", "NOAA NCEI, Global Significant Volcanic Eruptions Database"], "start": {"from": 1900, "to": 2025, "where": [{"column": "vei", "min": 3}]}, "breaks": [],
         "limits": ["Confirmed eruptions since 1700, counted in the year they began.", "Small and remote eruptions of earlier times are missing."]})
    yield "canada-tornadoes", simple("tornadoes-canada", "Tornadoes, Canada", "tornadoes", "canada-tornado-", "Canada", "begin_utc", "province", "rating", [
        words("id", "Number"), UTC, KNOWN, words("province", "Province"), words("name", "Where"), *POSITION, number("rating", "F/EF rating", "", "inferred from damage", "F scale, from April 2013 EF scale; empty: not rated", classes=[0, 1, 2, 3, 4, 5], classname="F/EF"), number("length_km", "Path length", "km", "surveyed", "empty: not recorded", log=True, real=True), number("width_m", "Path width", "m", "surveyed", "empty: not recorded", log=True),
        number("wind_kmh", "Strongest wind", "km/h", "inferred from damage", "estimate of the survey, since 2017", wind=True), DEATHS, HURT, PAGE],
        {"pair": ["rating", "length_km"], "one": "tornado", "many": "tornadoes", "license": "1980 to 2009 Open Government Licence, Canada; since 2017 CC BY-NC 4.0, Northern Tornadoes Project: not for commercial use", "last": 2025, "sources": ["Environment and Climate Change Canada, Canadian National Tornado Database 1980 to 2009", "Northern Tornadoes Project, Western University, since 2017"], "gap": [2010, 2016],
         "start": {"from": 1980, "to": 2025, "where": [{"column": "rating", "min": 1}]}, "breaks": [[2010, "No open record for 2010 to 2016", ""], [2017, "The Northern Tornadoes Project searches satellite pictures: about half of its EF1 and stronger were found that way", ""]],
         "limits": ["Two lists made in different ways. Do not compare their numbers as if they were one.", "No open record for 2010 to 2016."]}, {"place": "name", "begin_lat": "lat", "begin_lon": "lon"})


# ---- writing --------------------------------------------------------------------------------------------------------------------
def places():
    """States, counties and countries with their areas in km2, for rates per area. U.S. counties from the Census outlines."""
    import shapely
    from geography import atlas, decode_arcs, ring
    from tornadoes import Counties
    topo, county, out = atlas("us-atlas", "counties-10m"), Counties(), []
    arcs = decode_arcs(topo)
    for g in topo["objects"]["counties"]["geometries"]:
        groups = [[ring(arcs, r) for r in rings] for rings in ([g["arcs"]] if g["type"] == "Polygon" else g.get("arcs", []))]
        shape = shapely.union_all([shapely.Polygon(r[0], [h for h in r[1:] if len(h) > 3]).buffer(0) for r in groups if len(r[0]) > 3])
        if shape.is_empty:
            print("no outline for", g["id"])
            continue
        # equal-area cylinder: the area on the sphere is exact whatever the latitude
        flat = shapely.transform(shape, lambda p: np.column_stack([np.radians(p[:, 0]) * 6371.0088, np.sin(np.radians(p[:, 1])) * 6371.0088]))
        c, fips = shape.centroid, int(g["id"])
        out.append([fips, county(fips // 1000, fips % 1000), county.state.get(fips // 1000, ""), round(flat.area, 1), round(c.y, 3), round(c.x, 3)])
    return {"note": "land and inland water inside the county lines, km2; middle of the county", "columns": ["fips", "county", "state", "area_km2", "lat", "lon"], "counties": sorted(out)}


def us_grid():
    """Share of land in each cell of the map of the contiguous United States, so that coasts do not look emptier than they are."""
    import shapely
    from geography import atlas, decode_arcs, ring
    from science.workbench import GRIDS
    g, topo = GRIDS["United States"], atlas("us-atlas", "counties-10m")
    arcs, parts, used = decode_arcs(topo), [], set()
    for s in topo["objects"]["states"]["geometries"]:
        if int(s["id"]) in (2, 15) or int(s["id"]) > 56:
            continue
        for rings in ([s["arcs"]] if s["type"] == "Polygon" else s["arcs"]):
            used.update(k if k >= 0 else ~k for q in rings for k in q)
            r = [ring(arcs, q) for q in rings]
            flat = [np.column_stack(g["project"](np.array(q)[:, 1], np.array(q)[:, 0])) for q in r if len(q) > 3]
            if flat:
                parts.append(shapely.Polygon(flat[0], flat[1:]).buffer(0))
    land = shapely.union_all(parts)
    shapely.prepare(land)
    x, y = np.meshgrid(g["x0"] + np.arange(g["nx"]) * g["cell"], g["y0"] + np.arange(g["ny"]) * g["cell"])
    cells = shapely.box(x.ravel(), y.ravel(), x.ravel() + g["cell"], y.ravel() + g["cell"])
    share = shapely.area(shapely.intersection(land, cells)) / g["cell"] ** 2
    lines = [shapely.LineString(np.column_stack(g["project"](np.array(arcs[k])[:, 1], np.array(arcs[k])[:, 0]))).simplify(3) for k in sorted(used) if len(arcs[k]) > 1]
    lines = [np.round(shapely.get_coordinates(q)).astype(int).ravel().tolist() for q in lines if q.length > 15]
    print(f"grid of the contiguous states: {share.sum() * g['cell'] ** 2:,.0f} km2 in {int((share > 0).sum())} cells")
    return {"note": "Share of land and inland water of the contiguous United States in each cell, rows from south to north. Albers' equal-area cone (29.5, 45.5; 37.5 N, 96 W), lower left corner at x0, y0, in km.", **{k: g[k] for k in ("x0", "y0", "nx", "ny", "cell")}, "land": [round(float(v), 3) for v in share], "lines": lines}


def in_prices(t, info):
    """Beside every amount in dollars of the year the same in prices of 2024, after the consumer price index (pipeline/prices.py)."""
    cpi = pd.read_csv(ROOT / "science" / "cpi.csv").set_index("year")["cpi_u"]
    year, columns, long = t[info["time"]].dt.year, [], set()
    if info["hazard"] == "eruptions":                                        # some last for decades, and nobody wrote down in which year the loss came
        d = json.loads((DATA / "eruptions.json").read_text())
        long = {str(d["id"][i]) for i, minutes in d["dur"] if minutes > 366 * 1440}
    for c in info["columns"]:
        columns.append(c)
        if c["name"].endswith("_usd") and c["name"] in t:
            new = c["name"] + PRICES
            real = pd.to_numeric(t[c["name"]]).astype("float64") * cpi[int(PRICES)] / year.map(cpi)
            t = t.assign(**{new: real.where(~t["id"].astype(str).isin(long)).round().astype("Int64")})
            columns.append({**c, "name": new, "label": f"{c['label']} in {PRICES} prices", "what": "computed", "note": f"the amount times the consumer price index CPI-U of {PRICES} over that of its year; empty before {cpi.index[0]}{' and for eruptions of more than a year' if long else ''}. For prices only, not for more people and more things to lose"})
    return t, {**info, "columns": columns}


def write(name, t, info):
    t = t.copy()
    for c in t:
        if str(t[c].dtype).startswith("datetime64"):
            t[c] = t[c].astype("datetime64[ms]")
    t, info = in_prices(t, info)
    have, said = list(t.columns), [c["name"] for c in info["columns"]]
    assert have == said or set(have) == set(said), (name, set(have) ^ set(said))
    t = t[said]
    assert t["id"].is_unique, (name, t["id"][t["id"].duplicated()].head().tolist())
    path = OUT / f"{name}.parquet"
    t.to_parquet(path, index=False, compression="snappy", row_group_size=200000)
    when = t[info["time"]]
    print(f"{name:22s} {len(t):7d} rows {len(t.columns):3d} columns {path.stat().st_size / 1e6:6.2f} MB  {when.min():%Y-%m-%d} to {when.max():%Y-%m-%d}")
    return {"id": name, "file": f"datasets/tables/{name}.parquet", "rows": len(t), "bytes": path.stat().st_size, "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "first": f"{when.min():%Y-%m-%d}", "through": f"{when.max():%Y-%m-%d}", **info}


# The full databases, in the order of the library. What is not there yet is left out.
DATABASES = {
    "us-tornado": {"title": "Integrated tornado database, United States", "period": "1950 to 2026", "lead": "The two American lists joined tornado by tornado, with surveyed tracks, the texts of the weather offices, a probability for every join, quality flags, and every correction with its reason.", "one": {"tornadoes": "a tornado", "segments": "a piece of a tornado in one county", "tracks": "the line of a tornado", "spc_lines": "a line of the SPC list, unchanged", "survey_lines": "a line drawn by surveyors", "narratives": "the text for a piece", "episodes": "the text for an episode", "fatalities": "a person killed", "corrections": "a change, with old and new value"}},
    "us-thunderstorm-wind": {"title": "Severe thunderstorm wind reports, United States", "period": "1955 to 2026", "lead": "Every report of both American lists, paired, with measured and estimated speeds kept apart, times of 1992 and 2004 put right, speeds typed in the wrong unit corrected, and tornadoes and tropical cyclones close by.", "one": {"reports": "a report", "narratives": "the text for a report", "corrections": "a change, with old and new value"}},
    "station-wind": {"title": "Measured gusts at airports, United States", "period": "1997 to 2024", "lead": "The strongest gust of each day at 469 airports, with its minute, direction and kind of storm. Broken instruments are found by witnesses outside them, changes of the sensors are measured and adjusted, and thousands of strong gusts have their wind minute by minute.", "one": {"peaks": "a day with a gust of 30 knots or more at an airport", "stations": "an airport", "years": "a year at an airport, and whether it is complete", "instruments": "a span of time with the same instrument", "shapes": "a gust of 50 knots or more: gust factors, rise, fall, turn of the wind", "cyclones": "a tropical cyclone that passed an airport: strongest gust measured, and the wind of a model", "minutes": "a minute within an hour of such a gust", "hourly": "hours with the same month, direction and speed"}},
    "compound": {"title": "Hazards by county and day, United States", "period": "1996 to 2025", "lead": "Every county and day on which at least one of twelve hazards was reported, from tornadoes to ice storms. Made to ask which of them come together.", "one": {"county_days": "a county and a day with at least one hazard"}},
    "tornado-wind-benchmark": {"title": "Benchmark for wind models of moving tornadoes", "period": "2000 to 2026", "lead": "A model gets track, width, rating and speed of 1,180 tornadoes. It is tested with what it did not get: instruments that a tornado passed, the directions in which trees fell, and damage that did not set the rating.", "one": {"tornadoes": "a tornado with everything a model may know", "stations": "a pass at an airport instrument", "minutes": "a minute of an instrument", "directions": "something that fell, with its direction", "damage": "a place of damage with its limits of wind", "scale": "a degree of damage of the EF scale"}}}
DOCUMENTS = [["README.md", "Read me"], ["METHODOLOGY.md", "Method"], ["VALIDATION.md", "Validation"], ["DATA_DICTIONARY.csv", "Columns"], ["FLAGS.csv", "Quality flags"], ["SOURCES.json", "Sources with hashes"], ["RELATED.md", "Other datasets"], ["LICENSE.md", "License"], ["CHANGELOG.md", "Versions"], ["CITATION.cff", "Citation"]]


def databases():
    import importlib
    import pyarrow.parquet as pq
    from science.package import BUILDER
    path, out = ROOT / "datasets" / "dois.json", []
    dois = json.loads(path.read_text()) if path.exists() else {}               # written by science/publish.py --doi
    for name, d in DATABASES.items():
        home = ROOT / "datasets" / name
        if not (home / "data").exists():
            continue
        files = [{"name": p.stem, "file": p.relative_to(ROOT).as_posix(), "rows": (m := pq.read_metadata(p)).num_rows, "columns": m.num_columns, "bytes": p.stat().st_size, "one": d["one"].get(p.stem, "")} for p in home.glob("data/*.parquet")]
        order = list(d["one"])
        files.sort(key=lambda f: order.index(f["name"]) if f["name"] in order else 99)
        out.append({"id": name, "title": d["title"], "period": d["period"], "lead": d["lead"], "version": importlib.import_module(f"science.{BUILDER[name]}").VERSION, "doi": dois.get(name), "folder": f"datasets/{name}/", "files": files,
                    "documents": [[f, t] for f, t in DOCUMENTS if (home / f).exists()], "examples": [p.relative_to(ROOT).as_posix() for p in sorted(home.glob("examples/*"))]})
    return out


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    made = [write(n, *q) for n, q in [("us-tornado", us_tornado()), ("us-thunderstorm-wind", us_wind()), ("tropical-cyclones", cyclones()), ("tropical-landfalls", landfalls()), *others()]]
    flags = {n: {r["flag"]: r["meaning"] for r in pd.read_csv(ROOT / "science" / "dictionary" / f"{n}-flags.csv", keep_default_na=False).to_dict("records")} for n in ("us-tornado", "us-thunderstorm-wind") if (ROOT / "science" / "dictionary" / f"{n}-flags.csv").exists()}
    for m in made:
        m["flagnames"] = flags.get(m["id"], {})
    (ROOT / "datasets" / "catalog.json").write_text(json.dumps({"site": SITE, "version": VERSION, "tables": made, "databases": databases()}, ensure_ascii=False, indent=1, allow_nan=False), encoding="utf-8")
    (OUT / "us-grid.json").write_text(json.dumps(us_grid(), separators=(",", ":"), allow_nan=False), encoding="utf-8")
    (OUT / "places.json").write_text(json.dumps(places(), ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")


if __name__ == "__main__":
    main()
