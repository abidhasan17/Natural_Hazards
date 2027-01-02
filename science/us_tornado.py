"""
An integrated database of tornadoes in the United States since 1950 -> datasets/us-tornado/data/

    python science/provenance.py --fetch     # the original files
    python science/us_tornado.py             # about two minutes

One line for each tornado (tornadoes), one for each county piece of Storm Events (segments), the lines of the SPC list as they
are (spc_lines), the geometry (tracks), the surveyed lines (survey_lines), the texts (narratives, episodes), the dead (fatalities)
and every change that was made (corrections). The same joins and rules as the website, so the website shows rounded values of these.

Nothing is rounded here. An empty field means that no source has a number; a *_status column says why.
"""
import json
import re
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

sys.path[:0] = [str(Path(__file__).resolve().parent.parent), str(Path(__file__).resolve().parent.parent / "pipeline")]
import tornado_link as L                                                                   # noqa: E402
import tornadoes as T                                                                      # noqa: E402
import tornado_survey as V                                                                 # noqa: E402
from common import RAW                                                                     # noqa: E402
from science import linkage, registry                                                      # noqa: E402
from science.provenance import DATASETS, files                                             # noqa: E402

OUT, VERSION = DATASETS / "us-tornado" / "data", "0.9.0"
KEYS = ["spc_tornadoes", "spc_format", "storm_events", "storm_events_fatalities", "storm_events_format", "dat_lines", "counties"]
MILE, YARD = 1.609344, 0.9144
# Limits of the loss classes of the SPC list before 1996, in dollars, as its format description gives them.
CLASS = {1: (0, 50), 2: (50, 500), 3: (500, 5e3), 4: (5e3, 5e4), 5: (5e4, 5e5), 6: (5e5, 5e6), 7: (5e6, 5e7), 8: (5e7, 5e8), 9: (5e8, 5e9)}


# ---- the original files ---------------------------------------------------------------------------------------------------
def _tornado_rows(path):
    d = pd.read_csv(path, compression="gzip", dtype=str, keep_default_na=False)
    return d[d["EVENT_TYPE"].str.upper().str.startswith("TORNADO")].assign(file=path.name)


def storm_events():
    """All tornado rows of all years with all their fields, as text."""
    names = files("storm_events")
    kept = RAW / "science" / ("tornado_rows_" + re.sub(r"\D", "", names[-1].name)[-8:] + f"_{len(names)}_{sum(p.stat().st_size for p in names)}.parquet")
    if not kept.exists():
        kept.parent.mkdir(parents=True, exist_ok=True)
        with ProcessPoolExecutor(4) as pool:
            pd.concat(pool.map(_tornado_rows, names, chunksize=4), ignore_index=True).to_parquet(kept)
    return kept


def spc_text():
    """The SPC list exactly as it is in the file, with the number of each line."""
    s = pd.read_csv(files("spc_tornadoes")[0], dtype=str, keep_default_na=False, low_memory=False)
    s.insert(0, "line", np.arange(len(s)) + 2)
    return s


# ---- time -----------------------------------------------------------------------------------------------------------------
def zones():
    """Standard time of every county, hours from UTC: what the Weather Service writes into Storm Events for it, 2007 on."""
    out = Counter()
    for kind in ("wind",):
        w = pd.read_parquet(RAW / f"events_{kind}.parquet", columns=["STATE_FIPS", "CZ_FIPS", "CZ_TYPE", "CZ_TIMEZONE"])
        w = w[w["CZ_TYPE"].str.strip().eq("C") & w["CZ_TIMEZONE"].str.contains("-")]
        out.update(zip(w["STATE_FIPS"].astype(int).replace(L.TERRITORY) * 1000 + w["CZ_FIPS"].astype(int), w["CZ_TIMEZONE"].str.strip().map(L.utc_offset)))
    return out


def mend_hours(rows, spc):
    """
    Nothing in Storm Events is changed here: in 1993 to 1995 it is the SPC list that is an hour off (docs/AUDIT.md, F3).
    Returns {(year, number)} of the tornadoes for which that is so.
    """
    first = rows[rows["om"] >= 0].sort_values("b").drop_duplicates(["year", "om"]).merge(spc[["yr", "om", "b"]], left_on=["year", "om"], right_on=["yr", "om"], suffixes=("", "_spc"))
    gap = (first["b"] - first["b_spc"]).dt.total_seconds() / 60
    bad = first["year"].between(1993, 1995) & ((gap.abs() - 60).abs() <= 2)
    return {(int(y), int(o)): int(round(g)) for y, o, g in zip(first["year"][bad], first["om"][bad], gap[bad])}


# ---- place ----------------------------------------------------------------------------------------------------------------
def county_gap(lat, lon, fips):
    """km from each point to the outline of the county it is said to lie in; 0 inside, NaN where there is no such county."""
    import shapely
    from geography import atlas, decode_arcs, ring
    topo, whole = atlas("us-atlas", "counties-10m"), {}
    arcs = decode_arcs(topo)
    for g in topo["objects"]["counties"]["geometries"]:
        groups = [[ring(arcs, r) for r in rings] for rings in ([g["arcs"]] if g["type"] == "Polygon" else g.get("arcs", []))]
        whole[int(g["id"])] = shapely.union_all([shapely.Polygon(r[0], [h for h in r[1:] if len(h) > 3]).buffer(0) for r in groups if len(r[0]) > 3])
    out = np.full(len(lat), np.nan)
    for code, i in pd.Series(np.arange(len(lat))).groupby(np.asarray(fips)):
        g = whole.get(int(code)) if code == code else None
        if g is None or g.is_empty:
            continue
        k = i.to_numpy()
        k = k[~np.isnan(lat[k])]
        if not len(k):
            continue
        c = np.cos(np.radians(lat[k].mean()))
        flat = shapely.transform(g, lambda p: p * [c * 111.195, 111.195])
        out[k] = shapely.distance(flat, shapely.points(lon[k] * c * 111.195, lat[k] * 111.195))
    return out


def decimals(text):
    """How many decimals a position is given with, without zeros at the end. A hint at its precision, no more."""
    return text.str.extract(r"\.(\d*?)0*$")[0].fillna("").str.len()


# ---- the tables -----------------------------------------------------------------------------------------------------------
def dollars(text):
    """'25.00K' -> 25000.0; empty -> None, which is not the same as '0.00K'."""
    t = str(text).strip().upper()
    m = re.fullmatch(r"(\d*\.?\d+)([KMB]?)", t)
    return float(m[1]) * T.UNIT[m[2]] if m else None


def segments(rows, prob):
    """The county pieces of Storm Events: the original fields, the same as numbers, and how each was joined."""
    num = lambda k: pd.to_numeric(rows[k], errors="coerce")
    chain = prob.reindex(rows["piece_of"])
    d = pd.DataFrame({
        "event_id": num("EVENT_ID").astype("Int64"), "episode_id": num("EPISODE_ID").astype("Int64"), "tornado_id": "", "begin_utc": rows["b"], "end_utc": rows["e"],
        "begin_local_text": rows["BEGIN_DATE_TIME"], "end_local_text": rows["END_DATE_TIME"], "zone_text": rows["CZ_TIMEZONE"].str.strip(), "utc_offset_h": rows["CZ_TIMEZONE"].str.strip().map(L.utc_offset),
        "state": rows["STATE"].str.title(), "state_fips": rows["sf"].astype("Int64"), "county": rows["CZ_NAME"], "county_fips": rows["cf"].astype("Int64"), "wfo": rows["WFO"].str.strip(),
        "begin_lat": rows["la"], "begin_lon": rows["lo"], "end_lat": rows["lb"], "end_lon": rows["lp"], "begin_place": rows["BEGIN_LOCATION"], "end_place": rows["END_LOCATION"],
        "length_mi": rows["len"], "width_yd": rows["wid"], "rating_text": rows["TOR_F_SCALE"], "rating": rows["r"].astype("Int64"),
        "deaths_direct": num("DEATHS_DIRECT").astype("Int64"), "deaths_indirect": num("DEATHS_INDIRECT").astype("Int64"), "injuries_direct": num("INJURIES_DIRECT").astype("Int64"), "injuries_indirect": num("INJURIES_INDIRECT").astype("Int64"),
        "damage_property_text": rows["DAMAGE_PROPERTY"], "damage_property_usd": rows["DAMAGE_PROPERTY"].map(dollars), "damage_crops_text": rows["DAMAGE_CROPS"], "damage_crops_usd": rows["DAMAGE_CROPS"].map(dollars),
        "reported_by": rows["SOURCE"].str.strip(), "goes_on_in_state": rows["TOR_OTHER_CZ_STATE"], "goes_on_in_county": rows["TOR_OTHER_CZ_NAME"],
        "wind_mph": [T.wind_in_text(t, r) or None for t, r in zip(rows["EVENT_NARRATIVE"], rows["r"])],
        "join": rows["how"].replace({"same": "same entry", "chain": "by rule", "piece": "on the path", "sum": "by exact sums", "none": "none", "": "no list yet"}), "join_cost": rows["cost"], "join_probability": np.where(rows["how"].isin(["piece", "sum", "none"]), np.nan, chain["p"].to_numpy()),
        "entries_alike": chain["alike"].to_numpy(), "second_spc_number": chain["other"].to_numpy(), "second_probability": chain["p_other"].to_numpy(),
        **{"join_" + k: rows[k] for k in L.TERMS}, "file": rows["file"]})
    d.loc[rows["b"] < T.EF_FROM, "wind_mph"] = None                     # before the EF scale a speed in a text is somebody's guess from the class
    return d


def tornado(m, t, g, offset, late):
    """One line of the main table. m: the tornado as the website has it; t: its line in the SPC list or None; g: its rows in Storm Events."""
    b, year = m["b"], m["b"].year
    first = g[0] if g else None
    gap = (first["b"] - t.b).total_seconds() / 60 if g and t is not None else None
    e = {"begin_utc": b, "begin_source": "Storm Events" if g and b == first["b"] else "SPC", "spc_begin_utc": t.b if t is not None else pd.NaT, "storm_events_begin_utc": first["b"] if g else pd.NaT, "begin_difference_min": gap}
    # end and duration
    ends = [q["e"] for q in g if q["e"] == q["e"]]
    if g and year >= 1996 and ends:
        e["end_utc"], e["end_status"] = max(ends), "stated" if max(ends) > first["b"] else "same minute as the begin"
    elif t is not None and t.e == t.e and pd.Timedelta(0) <= t.e - t.b < pd.Timedelta(hours=6):
        e["end_utc"], e["end_status"] = t.e, "stated" if t.e > t.b else "same minute as the begin"
    else:
        e["end_utc"], e["end_status"] = pd.NaT, "not recorded"
    e["duration_min"] = (e["end_utc"] - (first["b"] if g and year >= 1996 else t.b)).total_seconds() / 60 if e["end_utc"] == e["end_utc"] else None
    e["utc_offset_standard_h"] = offset
    e["begin_local_standard"] = b + pd.Timedelta(hours=offset) if offset is not None else pd.NaT
    # place: as listed, before any surveyed line
    none = t is not None and t.elat == t.slat and t.elon == t.slon and t.len > 1
    if t is not None:
        e.update(begin_lat=t.slat, begin_lon=t.slon, end_lat=None if t.no_end else t.elat, end_lon=None if t.no_end else t.elon, position_source="SPC", end_position_status="not recorded" if t.no_end else "same as the begin" if none else "stated")
    else:
        last = g[-1]
        have = last["lb"] == last["lb"]
        e.update(begin_lat=first["la"], begin_lon=first["lo"], end_lat=last["lb"] if have else None, end_lon=last["lp"] if have else None, position_source="Storm Events", end_position_status="stated" if have else "not recorded")
    # size
    se_len, se_wid = sum(q["len"] for q in g if q["len"] == q["len"]), max([q["wid"] for q in g if q["wid"] == q["wid"]], default=0)
    length, width = (t.len, t.wid) if t is not None else (se_len, se_wid)
    e.update(length_mi=length or None, length_status="stated" if length else "not recorded", width_yd=width or None, width_status="stated" if width else "not recorded", width_kind="mean" if year < 1995 else "greatest",
             storm_events_length_mi=se_len if g else None, storm_events_width_yd=se_wid or None if g else None)
    # strength
    r, rates = m["r"], [int(q["r"]) for q in g if q["r"] == q["r"]]
    spc_r = int(t.mag) if t is not None else None
    how = "not rated" if r < 0 else "estimated by the SPC in 2016 from loss and length" if t is not None and t.fc else "highest along the path, above the SPC list" if spc_r is not None and r > spc_r else "assigned"
    e.update(rating=r if r >= 0 else None, rating_scale=("EF" if m["ef"] else "F"), rating_status=how, spc_rating=spc_r if spc_r is not None and spc_r >= 0 else None, storm_events_rating=max(rates, default=None),
             wind_mph=m["mph"] or None, wind_kind="estimated from damage" if m["mph"] else None, wind_source=None if not m["mph"] else "surveyed line" if m.get("said") == m["mph"] and not any(p["mph"] == m["mph"] and p["text"] and T.wind_in_text(p["text"], p["r"]) for p in m["pieces"]) else "survey text")
    # harm
    add = lambda k: sum(int(float(q[k] or 0)) for q in g) if g else None
    e.update(deaths_direct=m["dead"], injuries_direct=m["hurt"], storm_events_deaths=add("DEATHS_DIRECT"), storm_events_injuries=add("INJURIES_DIRECT"), storm_events_deaths_indirect=add("DEATHS_INDIRECT"), storm_events_injuries_indirect=add("INJURIES_INDIRECT"))
    # damage
    if year < 1996:
        c = int(t.loss) if t is not None and t.loss == t.loss else 0
        e.update(damage_usd=None, damage_low_usd=CLASS[c][0] if c in CLASS else None, damage_high_usd=CLASS[c][1] if c in CLASS else None, damage_status="class" if c in CLASS else "not recorded")
    else:
        said = [dollars(q["DAMAGE_PROPERTY"]) for q in g]
        known = [v for v in said if v is not None]
        if known:
            e.update(damage_usd=sum(known), damage_status="stated zero" if sum(known) == 0 else "stated" if len(known) == len(said) else "stated for a part of the path")
        elif t is not None and t.usd > 0:
            e.update(damage_usd=float(t.usd), damage_status="stated")
        else:
            e.update(damage_usd=None, damage_status="not recorded")
        e.update(damage_low_usd=e["damage_usd"], damage_high_usd=e["damage_usd"])
    crops = [v for v in (dollars(q["DAMAGE_CROPS"]) for q in g) if v is not None] if year >= 1996 else []
    e["crop_damage_usd"] = sum(crops) if crops else None
    e["spc_hour_off"] = late
    return e


def flags(d):
    """Quality flags, as a list of codes. Their meaning is in dictionary/flags.csv."""
    near = lambda a, b, rel, add: (a - b).abs() <= rel * a.abs() + add
    line = L.km(d["begin_lat"], d["begin_lon"], d["end_lat"], d["end_lon"]) / MILE
    f = {
        "T1": d["spc_hour_off"].notna(), "T2": d["spc_zone_code"].isin(["0", "6"]), "T3": d["begin_difference_min"].abs().gt(15) & d["spc_hour_off"].isna(), "T4": d["end_status"].eq("not recorded"),
        "P1": d["end_position_status"].eq("not recorded"), "P2": d["position_decimals"].le(1), "P3": d["county_gap_km"].gt(5),
        "L1": d["length_status"].eq("not recorded"), "L2": line > 1.2 * d["length_mi"] + 1, "L3": (line < 0.5 * d["length_mi"] - 1) & d["end_position_status"].ne("not recorded"),
        "W1": d["width_status"].eq("not recorded"), "W2": d["width_kind"].eq("mean"),
        "R1": d["rating"].isna(), "R2": d["rating_status"].str.startswith("estimated"), "R3": d["rating_status"].str.startswith("highest"), "R4": d["spc_rating"].notna() & d["storm_events_rating"].notna() & d["spc_rating"].ne(d["storm_events_rating"]),
        "H1": d["storm_events_deaths"].notna() & d["spc_deaths"].notna() & (d["deaths_direct"].ne(d["storm_events_deaths"]) | d["injuries_direct"].ne(d["storm_events_injuries"])),
        "D1": d["damage_status"].eq("class"), "D2": d["damage_status"].eq("not recorded"), "D3": d["damage_status"].eq("stated for a part of the path"),
        "J1": d["join"].eq("only SPC"), "J2": d["join"].eq("only Storm Events") & d["begin_utc"].dt.year.le(2025), "J3": d["join_probability"].lt(0.9), "J4": d["spc_lines"].str.contains(" "), "J5": d["maybe_same_as"].ne(""),
        "S1": d["track_kind"].eq("surveyed"), "S2": d["track_kind"].eq("surveyed in part")}
    codes, out = np.array(list(f)), np.column_stack([np.asarray(v.fillna(False), bool) for v in f.values()])
    return [" ".join(codes[q]) for q in out], {k: int(np.asarray(v.fillna(False), bool).sum()) for k, v in f.items()}


def build():
    rows = L.tidy_rows(storm_events())
    raw, spc = spc_text(), T.spc_list()
    first = raw.set_index("line")
    spc["no_end"] = first.loc[spc["line"], "elat"].astype(float).eq(0).to_numpy()
    spc["zone_code"] = first.loc[spc["line"], "tz"].to_numpy()
    spc["decimals"] = np.maximum(decimals(first.loc[spc["line"], "slat"]).to_numpy(), decimals(first.loc[spc["line"], "slon"]).to_numpy())
    rows = T.settle(L.link(rows, spc, scores=True))
    prob, learned = linkage.probability(rows, spc)
    county = T.Counties()
    made = T.build(rows, spc, county)
    listed = {m["id"]: list(m["path"]) for m in made}
    V.surveyed(made)
    T.fill_winds(made)
    return raw, spc, rows, prob, learned, county, made, listed


def main():
    raw, spc, rows, prob, learned, county, made, listed = build()
    late, offsets = mend_hours(rows, spc), {}
    for (code, h), n in zones().most_common():
        offsets.setdefault(code, h)
    by_state = {}
    for (code, h), n in Counter({(c // 1000, h): 0 for c, h in offsets.items()}).items():
        by_state.setdefault(code, Counter())
    for c, h in offsets.items():
        by_state.setdefault(c // 1000, Counter())[h] += 1
    line = {(t.yr, t.om): t for t in spc.itertuples()}
    group = {int(e): q for e, q in zip(rows["EVENT_ID"], rows.to_dict("records"))}
    table, geometry = [], []
    for m in made:
        g = [group[int(e)] for e in m["rows"]]
        t = line.get((m["b"].year if m["om"] is None else None, m["om"])) if m["om"] is None else None
        if m["om"] is not None:                                       # the year of the list is that of Central time, which can differ from that of UTC
            t = line.get((g[0]["year"], m["om"])) if g else next(line[(y, m["om"])] for y in (-m["id"] // 10 ** 6,))
        fips = m["fips"] if m["fips"] % 1000 else None
        offset = offsets.get(m["fips"]) if fips else None
        if offset is None and by_state.get(m["states"][0]):
            offset = by_state[m["states"][0]].most_common(1)[0][0]
        e = tornado(m, t, g, offset, late.get((t.yr, t.om)) if t is not None else None)
        kinds = {q["how"] for q in g}
        chance = [prob["p"].get(q["piece_of"]) for q in g if q["how"] in ("same", "chain")]
        kind = "surveyed" if "survey" in m and len(m["survey"]) == 1 else "surveyed in part" if "survey" in m else "one point" if len(set(m["path"])) == 1 else "two points" if len(m["path"]) == 2 else "through county lines"
        e.update(website_id=str(m["id"]) if m["id"] > 0 else f"{-m['id'] // 10 ** 6}n{-m['id'] % 10 ** 6}", state=county.state[m["states"][0]], state_fips=m["states"][0], county=(m["pieces"][0]["name"] if m["pieces"] else county(m["fips"] // 1000, m["fips"] % 1000) if fips else ""), county_fips=fips,
                 states=" ".join(str(s) for s in m["states"]), counties_fips=" ".join(dict.fromkeys(str(p["sf"] * 1000 + p["cf"]) for p in m["pieces"] if p["cf"])) or (str(fips) if fips else ""),
                 spc_number=t.om if t is not None else None, spc_lines=f"{t.line} {t.more_lines}".strip() if t is not None else "", spc_zone_code=t.zone_code if t is not None else "", spc_deaths=int(t.fat) if t is not None else None,
                 position_decimals=int(t.decimals) if t is not None else None, event_ids=" ".join(m["rows"]), segments=len(g),
                 join="only Storm Events" if t is None else "only SPC" if not g else "same entry" if kinds == {"same"} else "by exact sums" if "sum" in kinds else "by rule", join_probability=min([p for p in chance if p is not None and p == p], default=None),
                 track_kind=kind, survey_lines=" ".join(map(str, m.get("survey", []))))
        table.append(e)
        geometry.append((kind, m["path"], listed[m["id"]]))
    d = pd.DataFrame(table)
    # permanent numbers
    twice = raw.duplicated(["yr", "om"], keep=False).to_numpy()
    key = {n: f"spc:{y}:{o}" + (f":{x.replace(':', '')}" if w else "") for n, y, o, x, w in zip(raw["line"], raw["yr"], raw["om"], raw["time"], twice)}
    again = {}                                                     # entries that repeat another one belong to its tornado
    for e, n in zip(rows["EVENT_ID"], rows["double_of"]):
        if n:
            again.setdefault(int(n), []).append(f"se:{e}")
    keys = [[key[int(n)] for n in q.split()] + [f"se:{e}" for e in ids.split()] + [k for e in ids.split() for k in again.get(int(e), [])] for q, ids in zip(d["spc_lines"], d["event_ids"])]
    ids, known = registry.assign(keys, registry.read("us-tornado"), "UST", VERSION)
    registry.check(known)
    web = dict(zip(ids, (m["id"] for m in made)))
    for r in known:
        if r["status"] == "active" and not r["website"]:
            r["website"] = str(web[r["id"]])
    registry.write("us-tornado", known)
    d.insert(0, "tornado_id", ids)
    # the county it is said to begin in, as a test of the position
    d["county_gap_km"] = county_gap(d["begin_lat"].to_numpy("f8"), d["begin_lon"].to_numpy("f8"), d["county_fips"].to_numpy("f8", na_value=np.nan))
    d["maybe_same_as"] = same_again(d, rows, raw)
    d["flags"], counted = flags(d)
    seg = segments(rows, prob)
    home = {int(e): i for i, ids_ in zip(d["tornado_id"], d["event_ids"]) for e in ids_.split()}
    seg["tornado_id"] = seg["event_id"].map(home).fillna("")
    seg["repeats_event_id"] = pd.array([n or None for n in rows["double_of"]], "Int64")
    seg.loc[seg["repeats_event_id"].notna(), "join"] = "repeats another entry"
    write(d, seg, raw, geometry, rows, spc, late, learned, counted)


def same_again(d, rows, raw):
    """
    Pairs that may be one tornado: entries that are the same in everything, and pieces in the county where the office says
    the other one goes on, which begin within 2 km and 5 minutes of its end. Nothing is merged for it.
    """
    out = {i: set() for i in d["tornado_id"]}
    of_line = {int(n): i for i, q in zip(d["tornado_id"], d["spc_lines"]) for n in q.split()}
    whole = raw.drop(columns=["line", "om"]).agg("|".join, axis=1)
    for _, g in raw.loc[whole.duplicated(keep=False), "line"].groupby(whole):
        who = {of_line[n] for n in g}
        for a in who:
            out[a] |= who - {a}
    home = {int(e): i for i, ids in zip(d["tornado_id"], d["event_ids"]) for e in ids.split()}
    name = lambda c: c.str.upper().str.replace(r"[^A-Z]", "", regex=True).str.replace("SAINT", "ST")
    p = rows[["year", "b", "e", "la", "lo", "lb", "lp"]].assign(cz=name(rows["CZ_NAME"]), to=name(rows["TOR_OTHER_CZ_NAME"]), id=pd.to_numeric(rows["EVENT_ID"]).map(home))
    p = p[p["id"].notna()]
    told = p[p["to"] != ""]
    at = {k: (g["id"].to_numpy(), L.minutes(g["b"]), g["la"].to_numpy(), g["lo"].to_numpy()) for k, g in p[p["cz"].isin(set(told["to"]))].groupby(["year", "cz"])}
    for i, y, to, end, la, lo in zip(told["id"], told["year"], told["to"], L.minutes(told["e"]), told["lb"], told["lp"]):
        if (y, to) in at:
            ids, begin, a, o = at[y, to]
            for other in ids[(ids != i) & (np.abs(begin - end) <= 5) & (L.km(la, lo, a, o) <= 2)]:
                out[i].add(other)
                out[other].add(i)
    return [" ".join(sorted(out[i])) for i in d["tornado_id"]]


ORDER = ["tornado_id", "begin_utc", "end_utc", "begin_local_standard", "utc_offset_standard_h", "duration_min", "end_status", "state", "state_fips", "county", "county_fips", "states", "counties_fips", "begin_lat", "begin_lon", "end_lat", "end_lon", "position_source", "end_position_status", "position_decimals", "county_gap_km",
         "length_mi", "length_status", "width_yd", "width_status", "width_kind", "rating", "rating_scale", "rating_status", "wind_mph", "wind_kind", "wind_source", "deaths_direct", "injuries_direct", "damage_usd", "damage_low_usd", "damage_high_usd", "damage_status", "crop_damage_usd",
         "track_kind", "track_points", "track_km", "survey_lines", "flags", "join", "join_probability", "segments", "event_ids", "spc_number", "spc_lines", "maybe_same_as",
         "begin_source", "spc_begin_utc", "storm_events_begin_utc", "begin_difference_min", "storm_events_length_mi", "storm_events_width_yd", "spc_rating", "storm_events_rating", "storm_events_deaths", "storm_events_injuries", "storm_events_deaths_indirect", "storm_events_injuries_indirect", "website_id"]
WHOLE = ["utc_offset_standard_h", "state_fips", "county_fips", "position_decimals", "rating", "wind_mph", "deaths_direct", "injuries_direct", "track_points", "segments", "spc_number", "spc_rating", "storm_events_rating", "storm_events_deaths", "storm_events_injuries", "storm_events_deaths_indirect", "storm_events_injuries_indirect"]


def corrections(d, rows, raw, spc, late):
    """Everything that is not as the source has it: which record, which field, old and new value, why, and after what."""
    out, of_line = [], {int(n): i for i, q in zip(d["tornado_id"], d["spc_lines"]) for n in q.split()}
    home = {int(e): i for i, ids in zip(d["tornado_id"], d["event_ids"]) for e in ids.split()}
    for q in rows[rows["double_of"] > 0].to_dict("records"):
        out.append(("repeated", f"event {q['EVENT_ID']}", home.get(int(q["double_of"]), ""), "record", "a tornado of its own", f"repeats event {q['double_of']}", "An entry without a partner in the SPC list that begins within 1.5 km and 2 minutes of one that has a partner: the old version of a corrected entry.", "Storm Events"))
    stamp = lambda v: v.strftime("%Y-%m-%dT%H:%MZ")
    add = lambda rule, record, tornado_id, field, old, new, why, source: out.append((rule, record, tornado_id or "", field, old, new, why, source))
    text = raw.set_index("line")
    for t in spc.itertuples():
        q = text.loc[t.line]
        if q["tz"] == "6":
            add("zone-6", f"spc line {t.line}", of_line.get(t.line), "begin_utc", f"{q['date']} {q['time']} tz=6", stamp(t.b), "Code 6 is not explained in the format description. Storm Events has MDT for these, and all fall between April and September.", "Storm Events")
        if (t.yr, t.om) in late:
            add("spc-hour", f"spc line {t.line}", of_line.get(t.line), "begin_utc", stamp(t.b), stamp(t.b + pd.Timedelta(minutes=late[t.yr, t.om])), "The SPC list is exactly an hour off for most tornadoes of 1993 to 1995 outside Central time. Texts that name the clock time agree with Storm Events.", "Storm Events")
        if t.more_lines:
            for n in t.more_lines.split():
                add("one-tornado", f"spc line {n}", of_line.get(t.line), "line", f"a tornado of its own (line {n})", f"part of line {t.line}", "Cut at a county line: it begins within 300 m and a minute of the end of the other. By our count about one in ten of these joins is wrong.", "geometry of the list")
    n = lambda k: pd.to_numeric(rows[k], errors="coerce")
    for a, b, x, y, what in (("BEGIN_LAT", "BEGIN_LON", "la", "lo", "begin position"), ("END_LAT", "END_LON", "lb", "lp", "end position")):
        for q in rows[n(a).notna() & rows[x].isna()].to_dict("records"):
            add("no-place", f"event {q['EVENT_ID']}", home.get(int(q["EVENT_ID"])), what, f"{q[a]}, {q[b]}", "", "Lies outside the United States: a digit or a coordinate is missing.", "")
    b, e = (pd.to_datetime(rows[k], format="%d-%b-%y %H:%M:%S") for k in ("BEGIN_DATE_TIME", "END_DATE_TIME"))
    odd = (e < b) | (e - b > pd.Timedelta(hours=6))
    for q in rows[odd].to_dict("records"):
        add("no-end", f"event {q['EVENT_ID']}", home.get(int(q["EVENT_ID"])), "end_utc", q["END_DATE_TIME"], stamp(q["b"]), "More than six hours after the begin: no tornado lasts that long. The begin is used, so the duration counts as unknown.", "")
    for q in d[d["rating_status"].str.startswith("highest")].to_dict("records"):
        add("rating", f"spc line {q['spc_lines'].split()[0]}", q["tornado_id"], "rating", "not rated" if pd.isna(q["spc_rating"]) else str(int(q["spc_rating"])), str(int(q["rating"])), "The list has the rating of the first county. A tornado has the highest rating along its path, and the counties add up to the length in the list.", "Storm Events")
    return pd.DataFrame(out, columns=["rule", "record", "tornado_id", "field", "original", "corrected", "reason", "source"])


def write(d, seg, raw, geometry, rows, spc, late, learned, counted):
    OUT.mkdir(parents=True, exist_ok=True)
    wkt = lambda p: "LINESTRING (" + ", ".join(f"{round(o, 6)} {round(a, 6)}" for a, o in p) + ")" if len(set(p)) > 1 else f"POINT ({round(p[0][1], 6)} {round(p[0][0], 6)})"
    way = lambda p: float(sum(L.km(*a, *b) for a, b in zip(p, p[1:])))
    d["track_points"], d["track_km"] = [len(p) for _, p, _ in geometry], [way(p) for _, p, _ in geometry]
    d = d[ORDER + [c for c in d if c not in ORDER and c not in ("spc_hour_off", "spc_zone_code", "spc_deaths")]]
    for c in WHOLE:
        d[c] = pd.to_numeric(d[c], errors="coerce").astype("Int32")
    fixes = corrections(d, rows, raw, spc, late)
    text = rows[["EVENT_ID", "EVENT_NARRATIVE"]].assign(EVENT_ID=pd.to_numeric(rows["EVENT_ID"]))
    episodes = rows[rows["EPISODE_NARRATIVE"] != ""].drop_duplicates("EPISODE_ID")[["EPISODE_ID", "EPISODE_NARRATIVE"]]
    of_line = {int(n): i for i, q in zip(d["tornado_id"], d["spc_lines"]) for n in q.split()}
    lists = raw.assign(tornado_id=raw["line"].map(of_line).fillna(""))
    with_id = {int(n): i for i, q in zip(d["tornado_id"], d["survey_lines"]) for n in q.split()}
    lines = []
    for f in json.loads(files("dat_lines")[0].read_text()):
        a, parts = f["attributes"], (f.get("geometry") or {}).get("paths", [])
        p = [(y, x) for part in parts for x, y in part]
        clock = lambda v: pd.Timestamp(v, unit="ms") if v else pd.NaT
        lines.append({"objectid": a["objectid"], "tornado_id": with_id.get(a["objectid"], ""), "dat_event_id": a["event_id"], "begin_utc": clock(a["starttime"]), "end_utc": clock(a["endtime"]), "length_mi": a["length"], "width_yd": a["width"], "rating_text": a["efscale"], "max_wind_mph": a["maxwind"], "wfo": a["wfo"], "wkt": wkt(p) if p else ""})
    dead = pd.concat([pd.read_csv(p, compression="gzip", dtype=str, keep_default_na=False) for p in files("storm_events_fatalities")], ignore_index=True)
    dead = dead[dead["EVENT_ID"].isin(set(rows["EVENT_ID"]))]
    home = dict(zip(seg["event_id"], seg["tornado_id"]))
    dead = pd.DataFrame({"fatality_id": pd.to_numeric(dead["FATALITY_ID"]), "event_id": pd.to_numeric(dead["EVENT_ID"]), "tornado_id": pd.to_numeric(dead["EVENT_ID"]).map(home).fillna(""), "direct": dead["FATALITY_TYPE"].eq("D"), "date_local_text": dead["FATALITY_DATE"], "age": pd.to_numeric(dead["FATALITY_AGE"], errors="coerce").astype("Int32"), "sex": dead["FATALITY_SEX"], "place": dead["FATALITY_LOCATION"]})
    tables = {"tornadoes": d, "segments": seg.sort_values("event_id"), "tracks": pd.DataFrame({"tornado_id": d["tornado_id"], "track_kind": d["track_kind"], "wkt": [wkt(p) for _, p, _ in geometry], "listed_wkt": [wkt(p) for _, _, p in geometry]}),
              "spc_lines": lists, "survey_lines": pd.DataFrame(lines), "narratives": text.rename(columns=str.lower), "episodes": episodes.rename(columns=str.lower).assign(episode_id=lambda q: pd.to_numeric(q["episode_id"])), "fatalities": dead, "corrections": fixes}
    for name, t in tables.items():
        t = t.copy()
        for c in t:                                                   # times to the second are enough, and all readers know them
            if str(t[c].dtype).startswith("datetime64"):
                t[c] = t[c].astype("datetime64[ms]")
        t.to_parquet(OUT / f"{name}.parquet", index=False, compression="snappy", row_group_size=20000)
        print(f"{name:13s} {len(t):6d} rows {len(t.columns):3d} columns {(OUT / f'{name}.parquet').stat().st_size / 1e6:6.2f} MB")
    (OUT.parent / "linkage.json").write_text(json.dumps({"version": VERSION, "features": linkage.LEVELS, **learned, "flags": counted}, indent=1))
    print("flags", counted)
    print("corrections", fixes["rule"].value_counts().to_dict())


if __name__ == "__main__":
    main()
