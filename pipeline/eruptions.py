"""
Volcanic eruptions worldwide since 1700, and the largest of the last twelve thousand years.

    python pipeline/eruptions.py

  1. Smithsonian Global Volcanism Program, Volcanoes of the World: every confirmed eruption with its explosivity index.
  2. NOAA NCEI significant eruptions: deaths, how people died, damage. Joined by volcano and time.
"""
import json
import re

import pandas as pd
import requests

from common import CURATED, RAW
from hazel import Countries, database, place, words
from record import save, sparse

GVP = "https://webservices.volcano.si.edu/geoserver/GVP-VOTW/ows?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&typeName=GVP-VOTW:Smithsonian_VOTW_Holocene_"
FIRST = 1700
CLASS = {0: 0, 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 5, 8: 5}


def layer(name):
    path = RAW / f"gvp_{name.lower()}.json"
    if not path.exists():
        r = requests.get(GVP + name, timeout=120)
        r.raise_for_status()
        path.write_bytes(r.content)
    return pd.DataFrame([f["properties"] for f in json.loads(path.read_text())["features"]])


def turned(name):
    """'Ruiz, Nevado del' -> 'Nevado del Ruiz'"""
    name = re.sub(r"\s*\[.*?\]", "", name)
    a, _, b = name.partition(", ")
    return f"{b} {a}" if b else a


def stamp(y, m, d, last=False):
    """Date with the missing parts filled in, and how much is missing: 0 nothing, 1 the day, 2 the month too."""
    m, d = (int(v) if v == v and v else 0 for v in (m, d))
    loose = 2 if not m else 1 if not d else 0
    m, d = m or (12 if last else 1), d or (28 if last else 1)
    return pd.Timestamp(year=int(y), month=m, day=min(d, pd.Period(year=int(y), month=m, freq="D").days_in_month)), loose


def main():
    e, v, n, land = layer("Eruptions"), layer("Volcanoes"), database("volcanoes"), Countries()
    e = e[e["Activity_Type"] == "Confirmed Eruption"]
    v = v.drop_duplicates("Volcano_Number").set_index("Volcano_Number")
    old = e[(e["ExplosivityIndexMax"] >= 6) & (e["StartDateYear"] < FIRST) & e["Volcano_Number"].isin(v.index)].sort_values("StartDateYear")
    e = e[(e["StartDateYear"] >= FIRST) & e["Volcano_Number"].isin(v.index)]
    num = lambda q, k: 0 if (x := getattr(q, k, None)) is None or x != x else float(x)
    list_, by = [], {}
    for q in e.itertuples():
        t, loose = stamp(q.StartDateYear, q.StartDateMonth, q.StartDateDay)
        end = stamp(q.EndDateYear, q.EndDateMonth, q.EndDateDay, True)[0] if q.EndDateYear == q.EndDateYear and q.EndDateYear else None
        x = {"id": int(q.Eruption_Number), "t": t, "loose": loose, "end": end if end is not None and end > t else None, "vn": int(q.Volcano_Number), "v": q.ExplosivityIndexMax, "ncei": []}
        list_.append(x)
        by.setdefault(x["vn"], []).append(x)
    lone, spots = [], {k: (v.loc[k]["Longitude"], v.loc[k]["Latitude"]) for k in by}
    near = lambda x, y: [k for k, (a, b) in spots.items() if abs(a - x) < 0.4 and abs(b - y) < 0.3]
    known = pd.read_csv(CURATED / "eruption_names.csv").set_index("id")["name"].to_dict()
    for q in n[n["year"] >= FIRST].itertuples():
        t, loose = stamp(q.year, q.month, q.day)
        here = by.get(int(num(q, "volcanoLocationNewNum")), []) or [x for k in near(q.longitude, q.latitude) for x in by[k]]      # numbers change when a volcano is split
        some = [x for x in here if x["t"] - pd.Timedelta(days=40 if not x["loose"] else 370) <= t <= (x["end"] or x["t"]) + pd.Timedelta(days=200 if x["end"] is not None else 370)]
        if some:
            max(some, key=lambda x: (x["v"] if x["v"] == x["v"] else -1, -abs((x["t"] - t).days)))["ncei"].append(q)
        elif num(q, "deathsTotal") or num(q, "damageMillionsDollarsTotal"):
            lone.append((q, t, loose))
    code = {k: i for i, k in enumerate(sorted({x["vn"] for x in list_} | {int(q.volcanoLocationNewNum) for q, *_ in lone if q.volcanoLocationNewNum == q.volcanoLocationNewNum and q.volcanoLocationNewNum in v.index}))}

    def harm(qs):
        agents = []
        for q in sorted(qs, key=lambda q: -num(q, "deathsTotal")):
            agents += [a.strip() for a in str(q.agent or "").split(",") if a.strip() in "TPMmWGLISAFE" and a.strip()]
        page = {"by": list(dict.fromkeys(agents)), "houses": int(max(num(q, "housesDestroyedTotal") for q in qs)), "tsunami": next((int(q.tsunamiEventId) for q in sorted(qs, key=lambda q: -num(q, "deathsTotal")) if q.tsunamiEventId == q.tsunamiEventId), 0), "grade": [int(max(num(q, "deathsAmountOrderTotal") for q in qs)), int(max(num(q, "damageAmountOrderTotal") for q in qs))]}
        return {"dead": sum(num(q, "deathsTotal") for q in qs), "hurt": sum(num(q, "injuriesTotal") for q in qs), "usd": sum(num(q, "damageMillionsDollarsTotal") for q in qs) * 1e6, "page": {k: x for k, x in page.items() if x and x != [0, 0]}}

    events = []
    for x in list_:
        r, h = v.loc[x["vn"]], harm(x["ncei"]) if x["ncei"] else {}
        name = turned(r["Volcano_Name"])
        worst = max(x["ncei"], key=lambda q: num(q, "deathsTotal")) if x["ncei"] else None
        if worst is not None and num(worst, "deathsTotal") >= 20 and int(worst.year) != x["t"].year:
            name = f"{name}, eruption of {int(worst.year)}"          # the year it is known for, not the one it began
        name = known.get(x["id"], name)
        vei = x["v"] if x["v"] == x["v"] else None
        events.append({**x, "a": r["Latitude"], "o": r["Longitude"], "k": -1 if vei is None else CLASS[int(vei)], "v": vei, "s": [r["Country"].replace("Turkiye", "Türkiye")], "name": name, "vn": code[x["vn"]], **h})
    for q, t, loose in lone:
        k = int(num(q, "volcanoLocationNewNum"))
        vei = q.vei if q.vei == q.vei else None
        events.append({"id": f"n{q.id}", "t": t, "loose": loose, "a": q.latitude, "o": q.longitude, "k": -1 if vei is None else CLASS[int(vei)], "v": vei, "s": [v.loc[k]["Country"] if k in v.index else place(q.country, 1)], "name": turned(v.loc[k]["Volcano_Name"]) if k in v.index else turned(q.name), "vn": code.get(k, -1), **harm([q])})
    events.sort(key=lambda x: (x["t"], str(x["id"])))
    text = lambda s: None if s != s or s is None else s
    volcanoes = [[k, turned(v.loc[k]["Volcano_Name"]), text(v.loc[k]["Elevation"]), text(v.loc[k]["Primary_Volcano_Type"]), text(v.loc[k]["Tectonic_Setting"])] for k in code]
    save("eruptions", events, "Smithsonian Global Volcanism Program, NOAA NCEI Global Significant Volcanic Eruptions Database", max(x["t"] for x in events), vn=[x["vn"] for x in events], how="".join(((x.get("page") or {}).get("by") or ["-"])[0] if x.get("dead") else "-" for x in events), volcanoes=volcanoes,
         old=[[int(q.StartDateYear), turned(q.Volcano_Name), int(q.ExplosivityIndexMax), None if q.StartDateYearUncertainty != q.StartDateYearUncertainty else int(q.StartDateYearUncertainty), v.loc[q.Volcano_Number]["Country"]] for q in old.itertuples()])
    print(len(lone), "only in NOAA's list;", sum(bool(x.get("dead")) for x in events), "that killed;", len(volcanoes), "volcanoes")
    show = lambda x: (x["id"], x["name"], x["v"], str(x["t"])[:10], x["s"][0], int(x.get("dead") or 0), (x.get("page") or {}).get("by"))
    for title, key in (("deadliest", "dead"), ("largest", "v")):
        print(title, *[show(x) for x in sorted(events, key=lambda x: -(x.get(key) or 0))[:18]], sep="\n   ")


if __name__ == "__main__":
    main()
