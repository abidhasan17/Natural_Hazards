"""
Costs of tornado outbreaks and what insurers paid.

    python pipeline/tornado_losses.py      # after tornadoes.py

  1. NOAA NCEI Billion-Dollar Disasters: events named for their tornadoes, 1980-2024. Total cost,
     hail and straight-line wind of the same storms included.
  2. curated/tornado_losses.csv: single figures from regulators, insurers and industry reports.
"""
import csv
import json
import re
from collections import Counter

import numpy as np
import pandas as pd

from common import CURATED, DATA, RAW, download, write_json
from losses import NCEI, PRICE_YEAR

EPOCH = pd.Timestamp("1950-01-01")


def days_of_record():
    """{day: tornadoes of EF1 or stronger}, a day running from 12 to 12 UTC as on the site."""
    t = json.loads((DATA / "tornadoes.json").read_text())
    minute, count = np.cumsum(t["t"]), Counter()
    for m, r in zip(minute, t["r"]):
        if r not in "u0":
            count[(EPOCH + pd.Timedelta(days=int((m - 720) // 1440))).normalize()] += 1
    return t, minute, count


def main():
    t, minute, strong = days_of_record()
    slug = lambda d: f"{d:%Y%m%d}"
    lines = download(NCEI, RAW / "events-US-1980-2024.csv").read_text().splitlines()
    top = next(i for i, line in enumerate(lines) if line.startswith("Name,"))
    outbreaks = []
    for r in csv.DictReader(lines[top:]):
        if r["Disaster"] != "Severe Storm" or "tornado" not in r["Name"].lower():
            continue
        days = pd.date_range(pd.Timestamp(r["Begin Date"]), pd.Timestamp(r["End Date"]))
        busiest = max(days, key=lambda d: strong[d])
        outbreaks.append({"name": re.sub(r"\s+", " ", r["Name"]).strip(), "cost": round(float(r["CPI-Adjusted Cost"]) / 1000, 1), "then": round(float(r["Unadjusted Cost"]) / 1000, 2),
                          "deaths": int(r["Deaths"]), "day": f"tornadoes-{slug(busiest)}", "days": [slug(d) for d in days], "strong": strong[busiest]})
    refs = {r["ref"]: {k: r[k] for k in ("short", "text", "url")} for r in csv.DictReader(open(CURATED / "tornado_refs.csv", encoding="utf-8"))}
    names, rows = {v: int(k) for k, v in t["name"].items()}, []
    for r in csv.DictReader(open(CURATED / "tornado_losses.csv", encoding="utf-8")):
        if r["place"]:
            i = names[r["place"]]                                   # stops here when the name is not in tornado_names.csv
            begin = EPOCH + pd.Timedelta(minutes=int(minute[i]) - 360)
            if f"{begin:%Y-%m-%d}" != r["date"]:
                raise SystemExit(f"curated/tornado_losses.csv: {r['place']} was on {begin:%Y-%m-%d}, not {r['date']}")
            page = f"tornado-{t['id'][i]}"
        else:
            page = f"tornadoes-{r['date'].replace('-', '')}"
        rows.append({"page": page, "event": r["event"], "what": r["what"], "value": r["value"], "area": r["where"], "note": r["note"], "ref": r["ref"]})
        refs[r["ref"]]["used"] = True
    write_json(DATA / "tornado-losses.json", {"priceYear": PRICE_YEAR, "outbreaks": outbreaks, "rows": rows, "refs": {k: {q: v[q] for q in ("short", "text", "url")} for k, v in refs.items() if v.get("used")}})
    print(len(outbreaks), "billion-dollar outbreaks,", len(rows), "figures from reports")
    for o in sorted(outbreaks, key=lambda o: -o["cost"])[:12]:
        print(f"  {o['cost']:5.1f}  {o['name']}  {o['days'][0]} to {o['days'][-1]}, busiest {o['day']} ({o['strong']})")
    print("  no EF1+ tornado in the dates given:", [o["name"] for o in outbreaks if not o["strong"]])


if __name__ == "__main__":
    main()
