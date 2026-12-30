"""
NOAA Storm Events -> one table for each of the other hazards, 1996 to now.

    python pipeline/storm_events.py          # about 600 MB read; tables go to raw/

Before 1996 the database holds only tornadoes, thunderstorm wind and hail.
"""
import re
from concurrent.futures import ThreadPoolExecutor

import pandas as pd
import requests

from common import RAW
from tornado_events import URL, fetch, newest

GROUPS = {
    "wind": ["Thunderstorm Wind", "High Wind", "Strong Wind"],
    "flood": ["Flash Flood", "Flood", "Coastal Flood", "Lakeshore Flood", "Storm Surge/Tide", "Debris Flow", "Heavy Rain"],
    "winter": ["Winter Storm", "Blizzard", "Ice Storm", "Heavy Snow", "Lake-Effect Snow", "Winter Weather", "Sleet"],
    "fire": ["Wildfire"],
}
KEEP = ["EPISODE_ID", "EVENT_ID", "STATE", "STATE_FIPS", "YEAR", "EVENT_TYPE", "CZ_TYPE", "CZ_FIPS", "CZ_NAME", "WFO", "BEGIN_DATE_TIME", "CZ_TIMEZONE",
        "END_DATE_TIME", "INJURIES_DIRECT", "INJURIES_INDIRECT", "DEATHS_DIRECT", "DEATHS_INDIRECT", "DAMAGE_PROPERTY", "DAMAGE_CROPS", "SOURCE", "MAGNITUDE",
        "MAGNITUDE_TYPE", "FLOOD_CAUSE", "BEGIN_LOCATION", "END_LOCATION", "BEGIN_LAT", "BEGIN_LON", "END_LAT", "END_LON", "EPISODE_NARRATIVE", "EVENT_NARRATIVE"]
GROUP = {name.lower(): g for g, names in GROUPS.items() for name in names}


def year(name):
    d = fetch(name)[KEEP]
    g = d["EVENT_TYPE"].str.strip().str.lower().map(GROUP)
    return {k: d[g == k] for k in GROUPS}


def main():
    listing = requests.get(URL, timeout=60).text
    names = [n for n in newest(set(re.findall(r"StormEvents_\w+-ftp_v1\.0_d\d{4}_c\d{8}\.csv\.gz", listing)), "details") if int(re.search(r"_d(\d{4})_", n).group(1)) >= 1996]
    with ThreadPoolExecutor(4) as pool:
        parts = list(pool.map(year, names))
    RAW.mkdir(exist_ok=True)
    for k in GROUPS:
        d = pd.concat([p[k] for p in parts], ignore_index=True)
        d.to_parquet(RAW / f"events_{k}.parquet")
        print(k, len(d), "rows", d["YEAR"].min(), "to", d["YEAR"].max(), d["EVENT_TYPE"].value_counts().to_dict(), flush=True)


if __name__ == "__main__":
    main()
