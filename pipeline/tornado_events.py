"""
NOAA Storm Events -> one table with every tornado report since 1950.

    python pipeline/tornado_events.py          # about 700 MB read, 25 MB kept

Storm Events has one row per county, so a tornado that crosses three counties has three
rows. tornadoes.py joins them. Only the tornado rows are kept here, in raw/.
"""
import io
import re
from concurrent.futures import ThreadPoolExecutor

import pandas as pd
import requests

from common import RAW

URL = "https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/"
KEEP = ["EPISODE_ID", "EVENT_ID", "STATE", "YEAR", "EVENT_TYPE", "CZ_FIPS", "STATE_FIPS", "CZ_NAME", "WFO", "BEGIN_DATE_TIME",
        "CZ_TIMEZONE", "END_DATE_TIME", "INJURIES_DIRECT", "INJURIES_INDIRECT", "DEATHS_DIRECT", "DEATHS_INDIRECT",
        "DAMAGE_PROPERTY", "DAMAGE_CROPS", "SOURCE", "TOR_F_SCALE", "TOR_LENGTH", "TOR_WIDTH", "TOR_OTHER_CZ_STATE",
        "TOR_OTHER_CZ_NAME", "BEGIN_RANGE", "BEGIN_AZIMUTH", "BEGIN_LOCATION", "END_LOCATION", "BEGIN_LAT", "BEGIN_LON",
        "END_LAT", "END_LON", "EPISODE_NARRATIVE", "EVENT_NARRATIVE"]


def newest(names, kind):
    """The directory keeps old versions beside new ones: take the latest creation date of each year."""
    best = {}
    for name in names:
        m = re.match(rf"StormEvents_{kind}-ftp_v1\.0_d(\d{{4}})_c(\d{{8}})\.csv\.gz", name)
        if m and m.group(2) > best.get(m.group(1), ("", ""))[0]:
            best[m.group(1)] = (m.group(2), name)
    return [name for _, name in best.values()]


def fetch(name):
    r = requests.get(URL + name, timeout=300)
    r.raise_for_status()
    return pd.read_csv(io.BytesIO(r.content), compression="gzip", dtype=str, keep_default_na=False)


def tornado_rows(name):
    d = fetch(name)
    return d.loc[d["EVENT_TYPE"].str.upper().str.startswith("TORNADO"), KEEP]


def main():
    listing = requests.get(URL, timeout=60).text
    names = set(re.findall(r'StormEvents_\w+-ftp_v1\.0_d\d{4}_c\d{8}\.csv\.gz', listing))
    with ThreadPoolExecutor(6) as pool:
        rows = pd.concat(pool.map(tornado_rows, newest(names, "details")), ignore_index=True)
        dead = pd.concat(pool.map(fetch, newest(names, "fatalities")), ignore_index=True)
    dead = dead[dead["EVENT_ID"].isin(set(rows["EVENT_ID"]))]
    RAW.mkdir(exist_ok=True)
    rows.to_parquet(RAW / "tornado_rows.parquet")
    dead.to_parquet(RAW / "tornado_fatalities.parquet")
    print(len(rows), "county rows,", len(dead), "fatality records,", rows["YEAR"].min(), "to", rows["YEAR"].max())


if __name__ == "__main__":
    main()
