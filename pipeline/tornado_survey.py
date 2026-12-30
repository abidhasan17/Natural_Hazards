"""
What the surveyors drew and wrote down: the Damage Assessment Toolkit of the National Weather Service.

    python pipeline/tornado_survey.py      # data/tornado-scale.json, how the EF scale was used

surveyed(), called by tornadoes.py, gives tornadoes since 2007 the track line and the strongest
wind of their survey. The damage points themselves are read live by the website.
The service calls its data preliminary; the official numbers stay those of Storm Events.
"""
import json
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd
import requests

from common import DATA, RAW, write_json

SERVICE = "https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer/"
KM = 111.2


def ask(layer, **params):
    """One query, tried again when the service is busy."""
    for wait in (1, 3, 9, 0):
        r = requests.get(f"{SERVICE}{layer}/query", params={"where": "1=1", "f": "json", **params}, timeout=120)
        if r.ok and "error" not in r.json():
            return r.json()
        time.sleep(wait)
    raise SystemExit(f"The survey service refuses: {r.status_code} {r.text[:200]}")


def lines():
    """All surveyed track lines: strongest wind, times in UTC, and the points of the line."""
    kept = RAW / "dat_lines.json"
    if not kept.exists():
        n = ask(1, returnCountOnly="true")["count"]
        fields = "objectid,event_id,starttime,endtime,length,width,efscale,efnum,maxwind,wfo"
        page = lambda k: ask(1, outFields=fields, outSR=4326, geometryPrecision=5, orderByFields="objectid", resultOffset=k, resultRecordCount=2000)["features"]
        with ThreadPoolExecutor(3) as pool:
            kept.write_text(json.dumps([f for some in pool.map(page, range(0, n, 2000)) for f in some]))
    out = []
    for f in json.loads(kept.read_text()):
        path = [(y, x) for part in (f.get("geometry") or {}).get("paths", []) for x, y in part]
        a = f["attributes"]
        if len(path) > 1 and a["starttime"] and a["efscale"] not in ("TSTM/Wind", "Tropical"):
            out.append({"path": path, "b": a["starttime"] / 6e4, "r": a["efnum"] if a["efnum"] is not None and 0 <= a["efnum"] <= 5 else -1, "mph": int(a["maxwind"] or 0), "id": a["objectid"]})
    return out


def thin(path, limit=15):
    """Leaves out points that lie within `limit` meters of the line between their neighbors (Douglas and Peucker)."""
    p = np.array(path)
    c = np.cos(np.radians(p[0, 0]))
    keep, todo = {0, len(p) - 1}, [(0, len(p) - 1)]
    while todo:
        i, j = todo.pop()
        if j - i < 2:
            continue
        d = p[j] - p[i]
        d = np.array([d[0], d[1] * c])
        q = (p[i + 1:j] - p[i]) * [1, c]
        n = np.hypot(*d)
        off = np.abs(q[:, 0] * d[1] - q[:, 1] * d[0]) / n if n > 0 else np.hypot(q[:, 0], q[:, 1])
        k = int(off.argmax())
        if off[k] * KM * 1000 > limit:
            keep.add(i + 1 + k)
            todo += [(i, i + 1 + k), (i + 1 + k, j)]
    return [(round(float(a), 5), round(float(o), 5)) for a, o in p[sorted(keep)]]


def surveyed(made):
    """
    Ties lines to tornadoes and changes `made` in place: path, survey (line numbers), mph.
    A line fits when both of its ends lie near the ends on record. Where no single line does,
    each county piece looks for a line of its own.
    """
    L = lines()
    first, last = np.array([q["path"][0] for q in L]), np.array([q["path"][-1] for q in L])
    when, rate = np.array([q["b"] for q in L]), np.array([q["r"] for q in L])
    order = np.argsort(when)
    when_sorted = when[order]
    epoch = pd.Timestamp("1970-01-01")
    far = lambda p, q: KM * np.hypot(p[:, 0] - q[0], (p[:, 1] - q[1]) * np.cos(np.radians(q[0])))

    def candidates(a, z, t, r, miles):
        """(cost, line, backward) of every line that fits a track from a to z at time t."""
        lo, hi = np.searchsorted(when_sorted, [t - 1560, t + 1560])           # a day and a bit: some lines carry only a date
        k = order[lo:hi]
        if not len(k):
            return []
        reach, out = min(2.0, 0.4 + 0.24 * miles), []
        late = np.minimum(np.abs(when[k] - t) / 30, 2) + (rate[k] != r)
        for back, (p, q) in enumerate(((first, last), (last, first))):
            d0, d1 = far(p[k], a), far(q[k], z)
            for j in np.where((d0 < reach) & (d1 < reach))[0]:
                out.append((d0[j] + d1[j] + late[j] + 0.05 * back, int(k[j]), bool(back)))
        return out

    pairs = []
    for i, m in enumerate(made):
        if m["b"].year >= 2007 and m["len"] > 0.05:
            t = (m["b"] - epoch).total_seconds() / 60
            pairs += [(*c[:1], i, *c[1:]) for c in candidates(m["path"][0], m["path"][-1], t, m["r"], m["len"])]
    taken, whole = set(), 0
    for cost, i, k, back in sorted(pairs):
        if k in taken or "survey" in made[i]:
            continue
        taken.add(k)
        whole += 1
        made[i]["survey"], made[i]["path"] = [L[k]["id"]], thin(L[k]["path"][::-1] if back else L[k]["path"])
        if L[k]["mph"]:
            made[i]["said"] = L[k]["mph"]
    # Tornadoes drawn county by county.
    parts = 0
    for m in made:
        if m["b"].year < 2007 or "survey" in m or len(m["ends"]) < 2:
            continue
        path, ids, covered = [], [], 0
        # Pieces that do not meet were two tornadoes, or have a wrong position. One line through them would zigzag.
        if any(KM * np.hypot(p[1][0] - q[0][0], (p[1][1] - q[0][1]) * np.cos(np.radians(p[1][0]))) > 0.6 for p, q in zip(m["ends"], m["ends"][1:])):
            continue
        for a, z, b, r, miles in m["ends"]:
            c = [q for q in sorted(candidates(a, z, (b - epoch).total_seconds() / 60, r, miles)) if q[1] not in taken]
            if c:
                _, k, back = c[0]
                taken.add(k)
                ids.append(L[k]["id"])
                covered += miles
                path += L[k]["path"][::-1] if back else L[k]["path"]
                if L[k]["mph"] > m.get("said", 0):
                    m["said"] = L[k]["mph"]
            else:
                path += [a, z]
        if ids and covered > 0.4 * sum(e[4] for e in m["ends"]):
            m["survey"], m["path"] = ids, thin(path)
            parts += 1
        else:
            m.pop("said", None)
    print(whole, "tornadoes with a surveyed line,", parts, "more drawn county by county, of", sum(m["b"].year >= 2007 for m in made), "since 2007;", len(L) - len(taken), "of", len(L), "lines left over")


def use_of_scale():
    """How often surveyors chose each degree of damage, and the winds they gave for it. Counted by the service itself."""
    count = json.dumps([{"statisticType": "count", "onStatisticField": "objectid", "outStatisticFieldName": "n"}])
    one = lambda k: ask(0, where=f"damage = {k} AND efscale LIKE 'EF%'", groupByFieldsForStatistics="dod,windspeed", outStatistics=count)["features"]
    with ThreadPoolExecutor(3) as pool:
        d = pd.DataFrame([{"damage": k, **f["attributes"]} for k, some in zip(range(1, 29), pool.map(one, range(1, 29))) for f in some])
    d["mph"] = pd.to_numeric(d["windspeed"], errors="coerce")
    d = d[d["dod"].between(1, 12) & d["mph"].between(40, 320)]
    out = {}
    for (di, dod), g in d.sort_values("mph").groupby(["damage", "dod"]):
        c = g["n"].cumsum().to_numpy()
        at = lambda q: int(g["mph"].to_numpy()[np.searchsorted(c, q * c[-1])])
        out.setdefault(int(di), {})[int(dod)] = [int(c[-1]), at(0.1), at(0.5), at(0.9)]
    write_json(DATA / "tornado-scale.json", {"read": time.strftime("%Y-%m-%d"), "points": int(d["n"].sum()), "use": out})
    print(int(d["n"].sum()), "points in", len(out), "kinds; houses:", out.get(2))


if __name__ == "__main__":
    use_of_scale()
