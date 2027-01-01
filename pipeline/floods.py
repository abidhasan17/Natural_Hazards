"""
Floods in the United States since 1996, with what flood insurance paid for them.

    python pipeline/storm_events.py    # first
    python pipeline/floods.py

One flood is one episode of NOAA Storm Events: what one weather office wrote up as one event. Kept are those
that killed someone, cost at least half a million dollars, or reached far. Also writes data/flood-insurance.json:
how much of a house's value was lost at which depth of water, from the claims themselves.
"""
import csv

import numpy as np
import pandas as pd
import pyarrow.parquet as pq

from common import CURATED, DATA, RAW, write_json
from record import cut, dollars, minute, save
from tornado_link import TERRITORY, utc_offset
from tornadoes import Counties, clean

CLASS = [1e6, 1e7, 1e8, 1e9]
KINDS = {"Flash Flood": "Flash flood", "Flood": "Flood", "Coastal Flood": "Coastal flood", "Lakeshore Flood": "Lakeshore flood", "Storm Surge/Tide": "Storm surge", "Debris Flow": "Debris flow", "Heavy Rain": "Heavy rain"}


def rows(group):
    """Storm Events rows of one group, tidy: times in UTC (b, e) and as filed, in local standard time (lb, le), numbers as numbers."""
    d = pd.read_parquet(RAW / f"events_{group}.parquet")
    shift = pd.to_timedelta(d["CZ_TIMEZONE"].str.strip().map(utc_offset), unit="h")
    for new, old in (("b", "BEGIN_DATE_TIME"), ("e", "END_DATE_TIME")):
        d["l" + new] = pd.to_datetime(d[old], format="%d-%b-%y %H:%M:%S")
        d[new] = d["l" + new] - shift
    back = d["e"] < d["b"]
    d.loc[back, "e"], d.loc[back, "le"] = d["b"], d["lb"]
    for new, old in (("sf", "STATE_FIPS"), ("cf", "CZ_FIPS"), ("dead", "DEATHS_DIRECT"), ("dead2", "DEATHS_INDIRECT"), ("hurt", "INJURIES_DIRECT"), ("la", "BEGIN_LAT"), ("lo", "BEGIN_LON")):
        d[new] = pd.to_numeric(d[old], errors="coerce")
    d["sf"] = d["sf"].replace(TERRITORY)
    d[["dead", "dead2", "hurt"]] = d[["dead", "dead2", "hurt"]].fillna(0)
    d["usd"], d["crop"] = dollars(d["DAMAGE_PROPERTY"]), dollars(d["DAMAGE_CROPS"])
    d["fips"] = np.where(d["CZ_TYPE"] == "C", d["sf"] * 1000 + d["cf"], 0).astype(int)
    d["state"] = d["STATE"].str.title().str.replace(" Of ", " of ")
    return d


def place(names, state):
    """'Kerr, Travis and 8 more counties, Texas'"""
    n = list(dict.fromkeys(names))
    if len(n) <= 2:
        return " and ".join(n) + f", {state}"
    return f"{n[0]}, {n[1]} and {len(n) - 2} more, {state}"


def claims():
    """What the National Flood Insurance Program paid, by county and day of loss."""
    d = pq.read_table(RAW / "NfipClaimsV3.parquet", columns=["dateOfLoss", "countyCode", "floodEvent", "amountPaidOnBuildingClaim", "amountPaidOnContentsClaim", "amountPaidOnIncreasedCostOfComplianceClaim"]).to_pandas()
    paid = sum(pd.to_numeric(d[c], errors="coerce").astype(float).fillna(0) for c in d.columns[3:])
    d = pd.DataFrame({"day": pd.to_datetime(d["dateOfLoss"], utc=True, errors="coerce").dt.tz_localize(None).dt.floor("D"), "fips": pd.to_numeric(d["countyCode"], errors="coerce"), "event": d["floodEvent"].fillna(""), "paid": paid})
    d = d[d["day"].notna() & d["fips"].notna()]
    return d.groupby(["fips", "day", "event"]).agg(paid=("paid", "sum"), n=("paid", "size")).reset_index()


def depth():
    """Share of the building's value lost, by depth of water inside. Only the newer field: the old one mixes feet and inches."""
    c = ["interiorWaterDepth", "buildingDamageAmount", "buildingPropertyValue", "occupancyType", "numberOfFloorsInTheInsuredBuilding", "basementEnclosureCrawlspaceType", "netBuildingPaymentAmount", "yearOfLoss"]
    d = pq.read_table(RAW / "NfipClaimsV3.parquet", columns=c).to_pandas().apply(pd.to_numeric, errors="coerce").astype(float)
    d = d[d["interiorWaterDepth"].between(1, 144) & d["occupancyType"].isin([1, 11]) & (d["buildingPropertyValue"] >= 30e3) & (d["buildingDamageAmount"] > 0)]
    d["share"] = (d["buildingDamageAmount"] / d["buildingPropertyValue"]).clip(upper=1)
    edges = [1, 6, 12, 18, 24, 36, 48, 60, 72, 96, 145]
    cellar = d["basementEnclosureCrawlspaceType"].isin([1, 2])
    kinds = {"one": (~cellar) & (d["numberOfFloorsInTheInsuredBuilding"] == 1), "two": (~cellar) & d["numberOfFloorsInTheInsuredBuilding"].isin([2, 3]), "cellar": cellar}
    out = {}
    for k, some in kinds.items():
        g = d[some]
        out[k] = []
        for a, b in zip(edges, edges[1:]):
            q = g[g["interiorWaterDepth"].between(a, b - 1)]
            if len(q) >= 100:
                out[k].append([a, b, len(q), *[round(v, 3) for v in q["share"].quantile([0.1, 0.25, 0.5, 0.75, 0.9])], round(q["netBuildingPaymentAmount"].median())])
    # What the program paid each year, and how many claims there were.
    a = pq.read_table(RAW / "NfipClaimsV3.parquet", columns=["yearOfLoss", "amountPaidOnBuildingClaim", "amountPaidOnContentsClaim", "amountPaidOnIncreasedCostOfComplianceClaim"]).to_pandas().apply(pd.to_numeric, errors="coerce").astype(float)
    a["paid"] = a.iloc[:, 1:4].fillna(0).sum(axis=1)
    years = [[int(y), round(g["paid"].sum() / 1e6), len(g)] for y, g in a[a["yearOfLoss"] >= 1978].groupby("yearOfLoss")]
    write_json(DATA / "flood-insurance.json", {"claims": len(d), "first": int(d["yearOfLoss"].quantile(0.01)), "last": int(d["yearOfLoss"].max()), "kinds": out, "years": years})
    print(len(d), "claims with a depth inside;", {k: [(r[0], r[5]) for r in v] for k, v in out.items()})


def main():
    depth()
    d, county, nfip = rows("flood"), Counties(), claims()
    names = {q["episode"]: q["name"] for q in csv.DictReader(open(CURATED / "flood_names.csv", encoding="utf-8"))}
    by_county = {f: g for f, g in nfip.groupby("fips")}
    events = []
    wet = d[d["EVENT_TYPE"] != "Heavy Rain"].groupby("EPISODE_ID").size()
    cost = d.groupby("EPISODE_ID")[["dead", "usd"]].sum().reindex(wet.index)
    keep = wet.index[(cost["dead"] > 0) | (cost["usd"] >= 5e5) | (wet >= 25) | wet.index.isin(list(names))]
    for ep, g in d[d["EPISODE_ID"].isin(keep)].groupby("EPISODE_ID"):
        g = g.sort_values(["dead", "usd"], ascending=False)
        who = [county(q.sf, q.cf, q.CZ_NAME) if q.CZ_TYPE == "C" else q.CZ_NAME.title() for q in g.itertuples()]
        at = g[g["la"].between(-15, 72)]
        a, b = g["b"].min(), g["e"].max()
        first = g.loc[g["b"].idxmin(), "lb"]                       # the day at the place: a flood of the evening is not one of the next day
        ins, n, called = 0.0, 0, {}
        for f in set(g["fips"]) - {0}:
            c = by_county.get(f)
            if c is not None:
                c = c[(c["day"] >= a.floor("D") - pd.Timedelta(days=1)) & (c["day"] <= min(b, a + pd.Timedelta(days=20)).floor("D") + pd.Timedelta(days=1))]
                ins, n = ins + c["paid"].sum(), n + int(c["n"].sum())
                for e, p in c.groupby("event")["paid"].sum().items():
                    if e and "flood" not in e.lower():
                        called[e] = called.get(e, 0) + p
        name = max(called, key=called.get) if called and max(called.values()) > 0.3 * ins else ""
        top = [[KINDS[q.EVENT_TYPE], w, minute(q.lb), minute(q.le), int(q.dead), round(q.usd), None if q.la != q.la else round(q.la, 3), None if q.lo != q.lo else round(q.lo, 3), (q.FLOOD_CAUSE or "")] for q, w in zip(g.head(60).itertuples(), who)]
        said = [[w, cut(clean(q.EVENT_NARRATIVE), 1100)] for q, w in zip(g.head(60).itertuples(), who) if q.EVENT_NARRATIVE and (q.dead or q.usd >= 5e5)][:6]
        usd = g["usd"].sum()
        events.append({"id": int(ep), "t": first, "end": first + (b - a), "a": at["la"].iloc[0] if len(at) else None, "o": at["lo"].iloc[0] if len(at) else None, "k": int(np.searchsorted(CLASS, usd, "right")), "s": list(dict.fromkeys(g["state"])),
                       "dead": g["dead"].sum(), "hurt": g["hurt"].sum(), "usd": usd, "ins": ins, "name": names.get(ep) or place(who, g["state"].iloc[0]),
                       "page": {"text": cut(clean(g["EPISODE_NARRATIVE"].iloc[0]), 3000), "wfo": g["WFO"].iloc[0].strip(), "rows": top, "more": max(0, len(g) - 60), "say": said, "fips": sorted(set(g["fips"]) - {0}), "claims": n, "storm": name, "crop": round(g["crop"].sum()), "dead2": int(g["dead2"].sum())}})
    all_ = d[d["EVENT_TYPE"] != "Heavy Rain"].drop_duplicates("EPISODE_ID")
    save("floods", events, "NOAA Storm Events and FEMA flood insurance claims", d["b"].max(), episodes={int(y): int(n) for y, n in all_.groupby(all_["b"].dt.year).size().items()})
    for e in sorted(events, key=lambda e: -e["ins"])[:6]:
        print(f"  {e['t']:%Y-%m-%d} {e['name'][:60]:60s} paid {e['ins'] / 1e9:.2f} B, {e['page']['claims']} claims, {e['page']['storm']}")


if __name__ == "__main__":
    main()
