"""
Tests of the tornado database against information that did not go into it -> datasets/us-tornado/validation.json and VALIDATION.md

    python science/validate_us_tornado.py        # after us_tornado.py, about a minute
"""
import json
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

sys.path[:0] = [str(Path(__file__).resolve().parent.parent), str(Path(__file__).resolve().parent.parent / "pipeline")]
import tornado_link as L                                                                   # noqa: E402
import tornadoes as T                                                                      # noqa: E402
from science.provenance import DATASETS                                                    # noqa: E402
from science.us_tornado import OUT, VERSION, storm_events                                  # noqa: E402

ERAS = [(1950, 1992), (1993, 1995), (1996, 2006), (2007, 2025)]
ZONE = {"EST": -5, "EDT": -4, "CST": -6, "CDT": -5, "MST": -7, "MDT": -6, "PST": -8, "PDT": -7}
CLOCK = re.compile(r"\b(\d{1,2}):?(\d{2})\s*(a\.?m\.?|p\.?m\.?)?,?\s*\(?(EST|EDT|CST|CDT|MST|MDT|PST|PDT)\b", re.I)
era = lambda y: next((f"{a} to {b}" for a, b in ERAS if a <= y <= b), None)
pct = lambda a, b: round(100 * float(a) / float(b), 2) if b else None


def clock_times(text, day):
    """Times in UTC that a text names together with a zone, on the day itself and its neighbors."""
    out = []
    for m in CLOCK.finditer(text):
        h, minute, half = int(m[1]), int(m[2]), (m[3] or "").lower().replace(".", "")
        if minute > 59 or h > 24:
            continue
        h = h + 12 if half == "pm" and h < 12 else 0 if half == "am" and h == 12 else h
        out += [day + pd.Timedelta(days=d, hours=h - ZONE[m[4].upper()], minutes=minute) for d in (-1, 0, 1)]
    return out


def decoy(job):
    """Joins one year's rows with a list in which every tornado was moved. Whatever still finds a partner is a wrong join."""
    g, q, kind = job
    q = q.copy()
    if kind == "a week later":
        q["b"] += pd.Timedelta(days=7)
    else:
        north, east = {"0.7 degrees north": (0.7, 0), "0.9 degrees east": (0, 0.9)}[kind]
        for a, o in (("slat", "slon"), ("elat", "elon")):
            q[a] += north
            q[o] += east
        q[["f1", "f2", "f3", "f4"]] = -1
    return kind, len(g), int((L.match(g, q) >= 0).sum())


def main():
    t, s, spc, lines = (pd.read_parquet(OUT / f"{k}.parquet") for k in ("tornadoes", "segments", "spc_lines", "survey_lines"))
    text = pd.read_parquet(OUT / "narratives.parquet").set_index("event_id")["event_narrative"]
    year, out = t["begin_utc"].dt.year, {"version": VERSION}

    # 1. nothing lost, nothing twice
    used = [int(n) for q in t["spc_lines"] for n in q.split()]
    events = [int(e) for q in t["event_ids"] for e in q.split()]
    num = lambda c: pd.to_numeric(spc[c])
    out["books"] = {"spc_lines": len(spc), "spc_lines_used_once": len(used) == len(set(used)) == len(spc), "storm_events_rows": len(s), "rows_in_a_tornado": len(events), "rows_used_twice": len(events) - len(set(events)),
                    "rows_without_a_tornado": int((s["tornado_id"] == "").sum()), "deaths_spc": int(num("fat").sum()), "deaths_here": int(t.loc[t["spc_lines"] != "", "deaths_direct"].sum()), "injuries_spc": int(num("inj").sum()),
                    "injuries_here": int(t.loc[t["spc_lines"] != "", "injuries_direct"].sum()), "f5_ef5": int((t["rating"] == 5).sum())}

    # 2. the county where the office says that the tornado goes on
    name = lambda c: c.str.upper().str.replace(r"[^A-Z]", "", regex=True).str.replace("SAINT", "ST")
    q = s[(s["tornado_id"] != "") & (s["begin_utc"].dt.year <= 2025)].assign(cz=lambda d: name(d["county"]), to=lambda d: name(d["goes_on_in_county"]))
    mine, where = q.groupby("tornado_id")["cz"].agg(set), {k: g for k, g in q.groupby("cz")}
    there = joined = apart = 0
    for w in q[q["to"] != ""].itertuples():
        g = where.get(w.to)
        g = g[(g["begin_utc"] - w.begin_utc).abs() <= pd.Timedelta(hours=2)] if g is not None else []
        if not len(g):
            continue
        there += 1
        if w.to in mine[w.tornado_id]:
            joined += 1
        elif ((L.km(w.end_lat, w.end_lon, g["begin_lat"], g["begin_lon"]) <= 2) & ((g["begin_utc"] - w.end_utc).abs() <= pd.Timedelta(minutes=5))).any():
            apart += 1
    many = q[q["begin_utc"].dt.year.ge(2008) & q.duplicated("tornado_id", keep=False)].groupby("tornado_id")
    confirmed = sum(bool(set(g["to"]) & set(g["cz"])) for _, g in many)
    out["county_field"] = {"rows_naming_the_next_county": int((q["to"] != "").sum()), "with_a_row_there": there, "joined": joined, "percent": pct(joined, there), "not_joined_but_touching": apart, "percent_counting_only_touching": pct(joined, joined + apart),
                           "tornadoes_of_several_rows_since_2008": many.ngroups, "confirmed_by_the_field": confirmed, "percent_confirmed": pct(confirmed, many.ngroups)}

    # 3. decoys
    rows, listed = L.tidy_rows(storm_events()), T.spc_list()
    jobs = [(rows[rows["year"] == y].reset_index(), listed[listed["yr"] == y].reset_index(drop=True), k) for y in range(1950, 2026, 3) for k in ("a week later", "0.7 degrees north", "0.9 degrees east")]
    with ProcessPoolExecutor() as pool:
        d = pd.DataFrame(list(pool.map(decoy, jobs)), columns=["moved", "rows", "joined"]).groupby("moved").sum()
    out["decoys"] = {k: {"rows": int(v["rows"]), "joined": int(v["joined"]), "percent": pct(v["joined"], v["rows"])} for k, v in d.iterrows()}

    # 4. damage, which neither the rules nor the probability use. Only since 1996: before, both lists have classes from one source
    usd = pd.to_numeric(spc.set_index("line")["loss"])
    j = t[(t["join"] == "by rule") & year.between(1996, 2025) & t["damage_status"].eq("stated") & t["join_probability"].notna()].copy()
    j["spc"] = [sum(usd[int(n)] for n in q.split()) for q in j["spc_lines"]]
    j["spc"] *= np.where(j["begin_utc"].dt.year < 2007, 1e6, 1)
    j = j[j["spc"] > 0]
    rng = np.random.default_rng(1)
    j["agree"] = np.isclose(j["spc"], j["damage_usd"], rtol=0.1)
    j["chance"] = np.isclose(j.groupby(j["begin_utc"].dt.year)["spc"].transform(lambda v: rng.permutation(v.to_numpy())), j["damage_usd"], rtol=0.1)
    bands = [0, 0.5, 0.9, 0.99, 0.999, 1.0001]
    out["damage"] = [{"probability": f"{a:g} to {min(b, 1):g}", "tornadoes": len(g), "agree_percent": pct(g["agree"].sum(), len(g)), "by_chance_percent": pct(g["chance"].sum(), len(g))} for a, b in zip(bands, bands[1:]) if len(g := j[j["join_probability"].between(a, b, inclusive="left")])]
    p = t.loc[t["join"].eq("by rule"), "join_probability"]
    out["expected_wrong"] = {"joined_by_rule": int(p.notna().sum()), "expected_wrong": round(float((1 - p).sum()), 1), "percent": pct((1 - p).sum(), p.notna().sum())}

    # 5. clock times in the texts
    first = s[s["tornado_id"] != ""].sort_values("begin_utc").drop_duplicates("tornado_id").merge(t[["tornado_id", "begin_utc", "spc_begin_utc", "flags"]], on="tornado_id", suffixes=("_row", ""))
    got = []
    for w in first.itertuples():
        said = clock_times(text.get(w.event_id, "") or "", w.begin_utc.floor("D"))
        if said:
            near = lambda x: min(abs((q - x).total_seconds()) / 60 for q in said) if x == x else np.nan
            got.append((w.begin_utc.year, "T1" in w.flags.split(), near(w.begin_utc), near(w.spc_begin_utc)))
    c = pd.DataFrame(got, columns=["year", "hour_off", "here", "spc"])
    out["clock"] = {"texts_with_a_time_and_zone": len(c), "within_15_min_percent": pct((c["here"] <= 15).sum(), len(c)), "hour_off": {"texts": int(c["hour_off"].sum()), "here_within_15_min": int((c["hour_off"] & (c["here"] <= 15)).sum()), "spc_within_15_min": int((c["hour_off"] & (c["spc"] <= 15)).sum())}}

    # 6. does the touchdown lie in the county it is said to lie in?
    k = t[t["county_gap_km"].notna()].assign(era=lambda d: d["begin_utc"].dt.year.map(era))
    out["county_position"] = {e: {"tornadoes": len(g), "inside_percent": pct((g["county_gap_km"] == 0).sum(), len(g)), "within_2_km_percent": pct((g["county_gap_km"] <= 2).sum(), len(g)), "more_than_10_km": int((g["county_gap_km"] > 10).sum())} for e, g in k.groupby("era")}

    # 7. the ends on record against the line that the surveyors drew
    m = t[t["track_kind"].eq("surveyed")].copy()
    w = {int(a): b for a, b in zip(lines["objectid"], lines["wkt"])}
    ends = [[tuple(map(float, x.split())) for x in w[int(q)].split("(")[1].rstrip(")").split(", ")] for q in m["survey_lines"]]
    gap = lambda la, lo, at: L.km(la.to_numpy(), lo.to_numpy(), np.array([e[at][1] for e in ends]), np.array([e[at][0] for e in ends]))
    a = np.fmin(gap(m["begin_lat"], m["begin_lon"], 0), gap(m["begin_lat"], m["begin_lon"], -1))
    mi = np.array([sum(float(L.km(p[1], p[0], r[1], r[0])) for p, r in zip(e, e[1:])) for e in ends]) / 1.609344
    wide = m["survey_lines"].astype(int).map(lines.set_index("objectid")["width_yd"])
    both = wide.gt(0) & m["width_yd"].gt(0)
    span = lambda v: [round(float(x), 3) for x in np.nanpercentile(v, [50, 90, 99])]
    out["survey"] = {"tornadoes": len(m), "begin_km_50_90_99": span(a), "length_difference_mi_50_90_99": span(np.abs(mi - m["length_mi"].to_numpy("f8"))), "width_equal_percent": pct((wide[both] == m["width_yd"][both]).sum(), both.sum()),
                     "note": "only lines whose ends lie within 2 km of the ends on record were matched, so larger differences cannot appear here"}
    (DATASETS / "us-tornado" / "validation.json").write_text(json.dumps(out, indent=1))
    (DATASETS / "us-tornado" / "VALIDATION.md").write_text(report(out), encoding="utf-8")
    print(json.dumps(out, indent=1))
    sample(t, s, spc)


def report(v):
    """The same numbers in words. Made by this script, so they cannot drift apart."""
    b, c, w, k = v["books"], v["county_field"], v["expected_wrong"], v["clock"]
    n = lambda x: f"{x:,}"
    table = lambda head, rows: "\n".join(["| " + " | ".join(head) + " |", "|" + "---|" * len(head), *("| " + " | ".join(str(x) for x in r) + " |" for r in rows)])
    return f"""# Validation

Version {v['version']}. Written by `science/validate_us_tornado.py` from the data; `validation.json` has the same numbers.

Most of these tests use information that neither the joining rules nor the probabilities look at. **Agreement between the two lists is not used as a proof of accuracy**: the older part of Storm Events was filled from the SPC list, and since 1996 both come from the same weather offices.

## 1. Nothing is lost and nothing is counted twice

{table(["", "In the source", "Here"], [["Lines of the SPC list, each in exactly one tornado", n(b['spc_lines']), "all" if b['spc_lines_used_once'] else "NOT ALL"], ["Deaths in the SPC list", n(b['deaths_spc']), n(b['deaths_here'])], ["Injuries in the SPC list", n(b['injuries_spc']), n(b['injuries_here'])], ["Rows of Storm Events that belong to a tornado", n(b['storm_events_rows']), n(b['rows_in_a_tornado'])]])}

{n(b['rows_without_a_tornado'])} rows of Storm Events belong to no tornado. They are in `segments` with an empty `tornado_id`: entries that repeat another one, and rows from before 2007 without a partner. {b['f5_ef5']} tornadoes are rated F5 or EF5.

## 2. Does the tornado go on where the office says it does?

Since 2006 a row can name the county into which the tornado moves on. The joining does not use that field.

- {n(c['rows_naming_the_next_county'])} rows name a next county. For {n(c['with_a_row_there'])} there is a row in that county within two hours, and {n(c['joined'])} ({c['percent']}%) are joined with it.
- Of the others, only {c['not_joined_but_touching']} touch the next piece (2 km, 5 minutes). Counting those as missed, **{c['percent_counting_only_touching']}%** of the crossings are found. They carry the flag J5 and a number in `maybe_same_as`.
- The other way round: of {n(c['tornadoes_of_several_rows_since_2008'])} tornadoes of several rows since 2008, {c['percent_confirmed']}% are confirmed by the field. In most of the rest the field is empty.

## 3. How often does a wrong partner look right?

Every tornado of the SPC list was moved away, so that no true partner is left, and the lists were joined again. What still finds a partner is a wrong join.

{table(["Moved", "Rows", "Joined", "Share"], [[k2, n(d['rows']), n(d['joined']), f"{d['percent']}%"] for k2, d in v['decoys'].items()])}

The first two stay on the same busy days, where other tornadoes are near. That is the worst case, for a row whose true partner is missing from the list. Nearly all rows have one.

## 4. Is the probability honest?

Joins by rule have a probability (see [METHODOLOGY.md](METHODOLOGY.md)). Neither the rules nor the probability look at damage. So where a join is right, the damage in the two lists should agree more often than by chance, and more so for higher probabilities. Tornadoes since 1996 with a loss in both:

{table(["Probability", "Tornadoes", "Damage agrees", "By chance"], [[d['probability'], n(d['tornadoes']), f"{d['agree_percent']}%", f"{d['by_chance_percent']}%"] for d in v['damage']])}

Even the joins with a low probability agree far more often than by chance: most of them are right, and the probability is too low for them. From the probabilities alone, {w['expected_wrong']} of {n(w['joined_by_rule'])} joins by rule are expected to be wrong, {w['percent']}%. Taken with this table, that is rather too many than too few.

## 5. The clock

{n(k['texts_with_a_time_and_zone'])} texts name a clock time with its zone. {k['within_15_min_percent']}% of them lie within 15 minutes of `begin_utc` (many of the others speak of a later moment of the same tornado).

For {k['hour_off']['texts']} of the tornadoes with flag T1, where the two lists are an hour apart, a text names the time: {k['hour_off']['here_within_15_min']} agree with the time used here, {k['hour_off']['spc_within_15_min']} with the SPC list.

## 6. Does the touchdown lie in the county it is said to lie in?

{table(["Years", "Tornadoes", "Inside", "Within 2 km", "More than 10 km away"], [[k2, n(d['tornadoes']), f"{d['inside_percent']}%", f"{d['within_2_km_percent']}%", d['more_than_10_km']] for k2, d in v['county_position'].items()])}

Outlines are at a scale of 1:10 million, so a few hundred meters mean nothing. Positions more than 5 km outside carry the flag P3.

## 7. Listed ends against the surveyed line

For {n(v['survey']['tornadoes'])} tornadoes there is one line drawn by the surveyors. Half of the listed touchdowns are within {v['survey']['begin_km_50_90_99'][0]} km of its end, nine in ten within {v['survey']['begin_km_50_90_99'][1]} km. The lengths differ by less than {v['survey']['length_difference_mi_50_90_99'][1]} miles in nine of ten. The widths are equal in {v['survey']['width_equal_percent']}%.

Keep in mind that lines were only matched when both ends lie within 2 km of the ends on record, so larger differences cannot show up here.

## What is not validated

- **Ratings and winds.** They are judgments from damage. No independent measurement exists for nearly all tornadoes. Mobile radar found winds 1.2 to 1.5 classes higher than the rating (Wurman and others 2021, [doi:10.1073/pnas.2021535118](https://doi.org/10.1073/pnas.2021535118)).
- **Widths and lengths before 1995**, and everything about tornadoes that nobody reported.
- **The joins by a person.** `review/joins_to_judge.csv` has 200 of them, drawn at random in five groups, with both entries side by side and two empty columns for a verdict. We read the 40 doubtful ones. Most are right; the two that were not led to the last step of the method (exact sums). That reading was done by an AI assistant and does not replace a judgment by a tornado or wind engineering researcher.
"""


def sample(t, s, spc, n=200):
    """Joins for a person to judge: 40 at random of each kind, the doubtful ones in full view. The last columns are empty."""
    rng = np.random.default_rng(11)
    groups = {"same entry": t["join"].eq("same entry"), "by rule, before 1996": t["join"].eq("by rule") & t["begin_utc"].dt.year.lt(1996), "by rule, since 1996": t["join"].eq("by rule") & t["begin_utc"].dt.year.ge(1996) & t["join_probability"].ge(0.9),
              "probability under 0.9": t["join_probability"].lt(0.9), "may be one tornado": t["maybe_same_as"].ne("")}
    line, rows, out = spc.set_index("line"), {k: g for k, g in s.groupby("tornado_id")}, []
    for kind, pick in groups.items():
        for i in sorted(rng.choice(np.flatnonzero(pick), min(n // len(groups), int(pick.sum())), replace=False)):
            w = t.iloc[i]
            q = line.loc[int(w["spc_lines"].split()[0])] if w["spc_lines"] else None
            says = lambda g: f"{g.begin_local_text} {g.zone_text}, {g.county.title()} {g.state}, {g.rating_text or 'unrated'}, {g.length_mi} mi, {g.width_yd} yd, {g.deaths_direct} dead, {g.injuries_direct} hurt"
            out.append({"kind": kind, "tornado_id": w["tornado_id"], "probability": w["join_probability"], "spc_list": "" if q is None else f"{q['date']} {q['time']} tz {q['tz']}, {q['st']} county {q['f1']}, F{q['mag']}, {q['len']} mi, {q['wid']} yd, {q['fat']} dead, {q['inj']} hurt, {q['slat']} {q['slon']}",
                        "storm_events": " | ".join(says(g) for g in rows[w["tornado_id"]].itertuples()) if w["tornado_id"] in rows else "", "maybe_same_as": w["maybe_same_as"], "page": f"https://abidhasan17.github.io/Natural_Hazards/#tornado-{w['website_id']}", "right_join_yes_no": "", "your_note": ""})
    folder = DATASETS / "us-tornado" / "review"
    folder.mkdir(exist_ok=True)
    pd.DataFrame(out).to_csv(folder / "joins_to_judge.csv", index=False)
    print(len(out), "joins to judge")


if __name__ == "__main__":
    main()
