"""
Losses and insurance, joined to storms.

    python pipeline/losses.py

Three sources, kept apart because they do not measure the same thing:
  1. NOAA NCEI Billion-Dollar Disasters: total cost to the United States, 1980-2024.
  2. OpenFEMA NFIP Redacted Claims v3: federal flood insurance paid, 1978 on.
  3. curated/losses.csv: single figures typed in from official reports, one source each.
Also collects the links to the National Hurricane Center's storm reports.
"""
import csv
import json
import re
from datetime import date

import pandas as pd
import pyarrow.parquet as pq
import requests

from common import CURATED, DATA, RAW, download, write_json
from satellite import merge_index

NCEI = "https://www.ncei.noaa.gov/access/billions/events-US-1980-2024.csv"
FEMA = "https://www.fema.gov/about/reports-and-data/openfema/v3/NfipClaimsV3.parquet"
REPORTS = "https://www.nhc.noaa.gov/data/tcr/index.php?season={}&basin={}"
PRICE_YEAR = 2024
PAID = ["amountPaidOnBuildingClaim", "amountPaidOnContentsClaim", "amountPaidOnIncreasedCostOfComplianceClaim"]


def storm_table():
    s = pd.DataFrame(json.loads((DATA / "storms.json").read_text())["columns"])
    s["begin"] = pd.to_datetime(s["start"], utc=True)
    s["end"] = s["begin"] + pd.to_timedelta(s["days"], unit="D")
    s["words"] = s["name"].str.lower().str.findall(r"[a-z]+")
    return s


def find(storms, name, first, last):
    """The storm called `name` that was alive between two dates. None when not exactly one."""
    hit = storms[storms["words"].apply(lambda w: name.lower() in w) & (storms["begin"] <= last) & (storms["end"] >= first)]
    return hit["sid"].iloc[0] if len(hit) == 1 else None


def billion_dollar(storms, out):
    path, missed = download(NCEI, RAW / "events-US-1980-2024.csv"), []
    lines = path.read_text().splitlines()
    top = next(i for i, line in enumerate(lines) if line.startswith("Name,"))
    for r in csv.DictReader(lines[top:]):
        if r["Disaster"] != "Tropical Cyclone":
            continue
        # "Hurricane Lili (October 2002)". The month in the name is right even where the date
        # columns are not: the file dates Lili and Frances (1998) to August.
        name = re.match(r"(?:Hurricane|Tropical Storm|Typhoon)s? ([A-Z][a-z]+).*\((\w+ \d{4})\)", r["Name"])
        month = name and pd.Timestamp("1 " + name.group(2), tz="UTC")
        sid = name and find(storms, name.group(1), month, month + pd.offsets.MonthEnd() + pd.Timedelta(days=1))
        if not sid:
            missed.append(r["Name"])
            continue
        out.setdefault(sid, {})["us"] = {"cost": round(float(r["CPI-Adjusted Cost"]) / 1000, 1),
                                         "then": round(float(r["Unadjusted Cost"]) / 1000, 2), "deaths": int(r["Deaths"])}
    print(sum("us" in v for v in out.values()), "billion-dollar storms; not matched:", missed)


def flood_claims(storms, out):
    path = download(FEMA, RAW / "NfipClaimsV3.parquet")
    d = pq.read_table(path, columns=["floodEvent", "dateOfLoss"] + PAID).to_pandas().dropna(subset=["floodEvent"])
    d["paid"] = sum(pd.to_numeric(d[c], errors="coerce").fillna(0) for c in PAID)
    d["when"] = pd.to_datetime(d["dateOfLoss"], utc=True)
    d = d[d["paid"] > 0]
    recent = storms[(storms["season"] >= 1978) & storms["basin"].isin(["NA", "EP", "WP"]) & (storms["name"] != "")]
    for event, g in d.groupby("floodEvent"):
        words = set(re.findall(r"[a-z]+", event.lower()))
        # The same name comes back every six years, so match on the date of loss as well.
        for s in recent[recent["words"].apply(lambda w: bool(words & set(w)))].itertuples():
            q = g[(g["when"] >= s.begin - pd.Timedelta(days=2)) & (g["when"] <= s.end + pd.Timedelta(days=21))]
            if len(q) >= 10:
                had = out.setdefault(s.sid, {}).get("nfip", {"claims": 0, "paid": 0})
                out[s.sid]["nfip"] = {"claims": had["claims"] + len(q), "paid": had["paid"] + round(float(q["paid"].sum()))}
    print(sum("nfip" in v for v in out.values()), "storms with flood insurance claims")


def by_hand(storms, out):
    refs = {r["ref"]: {k: r[k] for k in ("short", "text", "url")} for r in csv.DictReader(open(CURATED / "refs.csv", encoding="utf-8"))}
    used = {}
    for r in csv.DictReader(open(CURATED / "losses.csv", encoding="utf-8")):
        hit = storms[(storms["season"] == int(r["season"])) & storms["words"].apply(lambda w: r["storm"].lower() in w)]
        if len(hit) > 1:
            hit = hit[hit["basin"] == r["basin"]]
        if len(hit) != 1:
            raise SystemExit(f"curated/losses.csv: {r['storm']} {r['season']} matches {len(hit)} storms")
        row = {"what": r["what"], "value": r["value"], "area": r["where"], "note": r["note"], "ref": r["ref"]}
        entry = out.setdefault(hit["sid"].iloc[0], {})
        entry.setdefault("rows", []).append(row)
        if r["usd"]:
            entry["abroad"] = float(r["usd"])
        used[r["ref"]] = refs[r["ref"]]
    print(sum(len(v.get("rows", [])) for v in out.values()), "figures from reports")
    return used


def reports(storms):
    """{sid: link to the NHC report}, read from NHC's own index pages."""
    by_atcf, links, http = {}, {}, requests.Session()
    for path in sorted((DATA / "seasons").glob("*.json")):
        if int(path.stem) >= 1991:
            by_atcf.update({r["atcf"]: r["sid"] for r in json.loads(path.read_text())["storms"] if r["atcf"]})
    for year in range(1991, date.today().year + 1):
        for basin in ("atl", "epac", "cpac"):
            page = http.get(REPORTS.format(year, basin), timeout=60)
            if page.ok:
                for href in re.findall(r'href=["\']?([^"\'> ]+\.pdf)', page.text):
                    code = re.search(r"((?:AL|EP|CP)\d{6})", href)
                    if code and code.group(1) in by_atcf:
                        sid, link = by_atcf[code.group(1)], requests.compat.urljoin(page.url, href)
                        # A few storms are listed twice, once with a file that is not there (Four of 2022).
                        if sid not in links or http.head(links[sid], timeout=60).status_code == 404:
                            links[sid] = link
    print(len(links), "storm reports linked")
    return links


def main():
    storms, out = storm_table(), {}
    billion_dollar(storms, out)
    flood_claims(storms, out)
    refs = by_hand(storms, out)
    for v in out.values():
        usd = v.get("us", {}).get("then", 0) * 1e9 + v.pop("abroad", 0)
        if usd:
            v["damage"] = {"usd": usd}
    today = date.today()
    write_json(DATA / "losses.json", {"priceYear": PRICE_YEAR, "nfipRead": f"{today.day} {today:%B %Y}", "storms": out, "refs": refs})
    merge_index(reports=reports(storms))


if __name__ == "__main__":
    main()
