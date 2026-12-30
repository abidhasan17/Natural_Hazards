"""
Costs of the hazards other than hurricanes and tornadoes.

    python pipeline/other_losses.py      # last, after the scripts of the hazards

  1. NOAA NCEI Billion-Dollar Disasters, 1980-2024: total cost in the United States.
  2. FEMA: money approved for families and committed for public repairs, by disaster declaration.
  3. curated/insured.csv: single figures from regulators, insurers and industry reports.
"""
import csv
import json
import re

import numpy as np
import pandas as pd

from common import CURATED, DATA, RAW, download, write_json
from losses import NCEI, PRICE_YEAR
from record import EPOCH

BILLION = {"floods": "Flooding", "winter-storms": "Winter Storm", "wildfires": "Wildfire", "storm-winds": "Severe Storm"}
FEMA = {"floods": ["Flood"], "winter-storms": ["Snowstorm", "Severe Ice Storm", "Winter Storm", "Freezing"], "wildfires": ["Fire"], "earthquakes": ["Earthquake"], "eruptions": ["Volcanic Eruption", "Volcano"], "tsunamis": ["Tsunami"]}
ONE = {"floods": "flood", "winter-storms": "snow", "wildfires": "fire", "storm-winds": "wind", "earthquakes": "quake", "tsunamis": "tsunami", "eruptions": "eruption"}
API = "https://www.fema.gov/api/open/"
# Regions as NOAA names them in its titles; states are matched by their own names.
NEW_ENGLAND = "Maine New_Hampshire Vermont Massachusetts Rhode_Island Connecticut"
AREAS = {"Fort Lauderdale": "Florida", "Houston": "Texas", "New England": NEW_ENGLAND, "Northeast": NEW_ENGLAND + " New_York New_Jersey Pennsylvania", "Upper Midwest": "Iowa Minnesota South_Dakota Wisconsin Nebraska",
         "Pacific Northwest": "Oregon Washington", "West Coast": "California Oregon Washington Nevada", "Tennessee": "Tennessee", "North Central": "Nebraska Iowa Missouri South_Dakota", "Western": "California Oregon Washington"}


def record(path):
    """Begin, end, damage, class and id of every event of a hazard."""
    j = json.loads((DATA / f"{path}.json").read_text(encoding="utf-8"))
    t = np.cumsum(j["t"])
    d = pd.DataFrame({"id": [str(v) for v in j["id"]], "b": EPOCH + pd.to_timedelta(t, unit="m"), "k": [-1 if c == "u" else int(c) for c in j["k"]], "v": [v or 0 for v in j["v"]]})
    for c in ("dur", "usd", "dead"):
        d[c] = 0.0
        for i, v in j[c]:
            d.loc[i, c] = v
    d["e"] = d["b"] + pd.to_timedelta(d["dur"], unit="m")
    also = {i: [j["places"][q] for q in rest] for i, *rest in j["also"]}
    d["at"] = [{j["places"][q]} | set(also.get(i, [])) for i, q in enumerate(j["s"])]
    d["paid"] = d["usd"]
    for i, v in j["ins"]:
        d.loc[i, "paid"] += v
    return d


def named(title, states):
    """States a title speaks of, by name or by region."""
    found = {n for n in states if re.search(rf"(?<!West )\b{n}\b", title)}
    return found or {w.replace("_", " ") for k, v in AREAS.items() if k in title for w in v.split()}


def main():
    lines = download(NCEI, RAW / "events-US-1980-2024.csv").read_text().splitlines()
    big = list(csv.DictReader(lines[next(i for i, line in enumerate(lines) if line.startswith("Name,")):]))
    decl = pd.read_csv(download(API + "v2/DisasterDeclarationsSummaries.csv", RAW / "fema_declarations.csv"), low_memory=False)
    paid = pd.read_csv(download(API + "v1/FemaWebDisasterSummaries.csv", RAW / "fema_amounts.csv")).drop_duplicates("disasterNumber").set_index("disasterNumber")
    states = pd.read_csv(CURATED / "states.csv").set_index("st")["name"].to_dict()
    refs = {r["ref"]: {k: r[k] for k in ("short", "text", "url")} for r in csv.DictReader(open(CURATED / "insured_refs.csv", encoding="utf-8"))}
    insured, out = list(csv.DictReader(open(CURATED / "insured.csv", encoding="utf-8"))), {"refs": refs}
    for path in ONE:
        if not (DATA / f"{path}.json").exists():
            continue
        d, L = record(path), {"priceYear": PRICE_YEAR, "billion": [], "insured": [], "fema": []}
        for r in big:
            name = re.sub(r"\s+", " ", r["Name"]).strip()
            if r["Disaster"] != BILLION.get(path) or (path == "storm-winds" and "derecho" not in name.lower()):
                continue
            a, b = pd.Timestamp(r["Begin Date"]), pd.Timestamp(r["End Date"]) + pd.Timedelta(days=1)
            some = d[(d["b"] < b) & (d["e"] >= a - pd.Timedelta(hours=12))]
            shared = (some["e"].clip(upper=b) - some["b"].clip(lower=a)) / (some["e"] - some["b"] + pd.Timedelta(hours=1))
            some = some[(shared > 0.4) | ((some["b"] >= a - pd.Timedelta(days=2)) & (path != "winter-storms"))]
            if path in ("floods", "wildfires"):
                where = named(name, set(states.values()))
                some = some[some["at"].map(lambda q: bool(q & where)).astype(bool)]
            if path == "winter-storms":
                some = some[(some["k"] == 6) == ("ice" in name.lower().split())]
            best = some.sort_values(["paid", "k", "v"] if path in ("floods", "wildfires") else ["v", "usd"], ascending=False)
            if path == "storm-winds":
                n = json.loads((DATA / "storm-winds.json").read_text())["count"]
                best = some.assign(n=[n[i] for i in some.index]).sort_values("n", ascending=False)
            L["billion"].append({"name": name, "cost": round(float(r["CPI-Adjusted Cost"]) / 1000, 1), "then": round(float(r["Unadjusted Cost"]) / 1000, 2), "dead": int(r["Deaths"]), "go": f"{ONE[path]}-{best['id'].iloc[0]}" if len(best) and (b - a).days < 60 else None})
        L["billion"].sort(key=lambda o: -o["cost"])
        for r in insured:
            if r["hazard"] == path:
                at = pd.Timestamp(r["date"])
                near = d[(d["b"] - at).abs() <= pd.Timedelta(days=2)].sort_values(["usd", "k", "v"], ascending=False)
                if not len(near):
                    raise SystemExit(f"curated/insured.csv: nothing in {path} near {r['date']}")
                L["insured"].append({k: r[k] for k in ("name", "value", "where", "note", "ref")} | {"go": f"{ONE[path]}-{near['id'].iloc[0]}"})
        g = decl[decl["incidentType"].isin(FEMA.get(path, [])) & ~decl["declarationTitle"].str.contains("EXPLOSION", case=False)].drop_duplicates("disasterNumber").copy()   # 11 September 2001 is filed as a fire
        for c, new in (("totalAmountIhpApproved", "families"), ("totalObligatedAmountPa", "public")):
            g[new] = g["disasterNumber"].map(paid[c]).fillna(0)
        g = g.assign(all=g["families"] + g["public"]).nlargest(10, "all")
        L["fema"] = [{"no": int(q.disasterNumber), "title": q.declarationTitle.title().replace("And", "and"), "state": states.get(q.state, q.state), "year": int(str(q.incidentBeginDate)[:4]), "families": round(q.families), "public": round(q.public)} for q in g.itertuples() if q.all > 1e6]
        out[path] = L
        print(path, len(L["billion"]), "billion-dollar events;", [(o["name"][:38], o["go"]) for o in L["billion"][:3]], "| FEMA", [(q["title"][:26], q["state"], round((q["families"] + q["public"]) / 1e6)) for q in L["fema"][:3]], "| insured", [q["go"] for q in L["insured"]])
    write_json(DATA / "other-losses.json", out)


if __name__ == "__main__":
    main()
