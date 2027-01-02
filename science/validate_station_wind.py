"""
Tests of the gusts at airports against what was not used to make them -> datasets/station-wind/validation.json, VALIDATION.md, review/storm-reports.csv

    python science/validate_station_wind.py          # about a minute; loads the storm reports of the Hurricane Center once

1. Tropical cyclone reports of the National Hurricane Center: strongest gust and two-minute wind at airports, typed in by hand there.
2. The two archives of NOAA against each other, year by year.
3. One-minute data: does the strongest minute equal the gust?
4. Without witnesses: what the rule takes out, by strength.
5. Instruments: trend of yearly maxima before and after the adjustment, next to the two-minute wind.
"""
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
import requests
from scipy import stats

sys.path[:0] = [str(Path(__file__).resolve().parent.parent), str(Path(__file__).resolve().parent.parent / "pipeline")]
from common import DATA, RAW                                                               # noqa: E402
from science.provenance import DATASETS                                                    # noqa: E402

HOME, KEPT = DATASETS / "station-wind", RAW / "storm_reports"
NHC, AGENT = "https://www.nhc.noaa.gov/data/tcr/", {"User-Agent": "natural-hazards-record research script"}


def get(url, path):
    if not path.exists():
        r = requests.get(url, headers=AGENT, timeout=90)
        path.write_bytes(r.content if r.ok else b"")
    return path


def storm_reports(names):
    """Text of the report of each storm in names, like 'Ike 2008'."""
    import pymupdf
    KEPT.mkdir(parents=True, exist_ok=True)
    years = sorted({n[-4:] for n in names})
    with ThreadPoolExecutor(6) as pool:
        pages = list(pool.map(lambda y: get(f"{NHC}index.php?season={y}&basin=atl", KEPT / f"index_{y}.html").read_text(errors="replace"), years))
    found = {f"{name.title()} {y}": href.split("/")[-1] for y, t in zip(years, pages) for href, name in re.findall(r'href="([^"]*?(?:AL|EP)\d{6}_(\w+?)\.pdf)"', t)}
    wanted = [n for n in names if n in found]
    with ThreadPoolExecutor(6) as pool:
        files = list(pool.map(lambda n: get(NHC + found[n], KEPT / found[n]), wanted))
    pymupdf.TOOLS.mupdf_display_errors(False)
    return {n: "\n".join(p.get_text() for p in pymupdf.open(f)) for n, f in zip(wanted, files) if f.stat().st_size > 1000}


ROW = re.compile(r"^\W*(?:[a-z]\s)?(?:\d\d/\s?\d{4}\s+\d{3,4}(?:\.\d)?\s?[iI]?\s+)?(\d\d)/\s?\d{4}\s+(\d{2,3})\s?[iI]?\s+(\d{2,3})\s?[iI]?(?![\d.])")


def rows_of(text, airports):
    """Airport, day of the month (UTC), two-minute wind and gust in knots from the table of a report. Only rows that read without doubt."""
    marks = [(m.start(), m.end(), m[1]) for m in re.finditer(r"\((K[A-Z]{3}|TJ[A-Z]{2}|PH[A-Z]{2})\)", text)]
    for k, (_, a, icao) in enumerate(marks):
        if icao not in airports:
            continue
        b = text[a:marks[k + 1][0] if k + 1 < len(marks) else a + 300][:300]
        b = re.sub(r"\s+", " ", re.sub(r"\([^)]*\)", " ", b))
        m = ROW.match(b)
        if m and int(m[2]) <= int(m[3]):
            yield icao, int(m[1]), int(m[2]), int(m[3])


def main():
    p = pd.read_parquet(HOME / "data" / "peaks.parquet")
    V = {}
    # 1 --- storm reports
    t = p[p["storm"].eq("tropical cyclone") & p["speed_kt"].ge(40)]
    names = t.groupby("cyclone").size().sort_values(ascending=False).index.tolist()
    texts, rows = storm_reports(names), []
    for name, text in texts.items():
        for icao, day, mean, gust in rows_of(text, set(p["icao"])):
            rows.append({"cyclone": name, "icao": icao, "day_utc": day, "report_two_minute_kt": mean, "report_gust_kt": gust})
    r = pd.DataFrame(rows).sort_values("report_gust_kt").drop_duplicates(["cyclone", "icao"], keep="last")
    near = p[p["cyclone"].ne("")].sort_values("speed_kt").groupby(["cyclone", "icao"]).tail(1)
    r = r.merge(near[["cyclone", "icao", "date", "speed_kt", "wind2_kt", "evidence", "doubtful"]], on=["cyclone", "icao"])
    r = r[r["report_gust_kt"].ge(34)].sort_values(["cyclone", "icao"]).reset_index(drop=True)
    d = r["speed_kt"] - r["report_gust_kt"]
    V["storm_reports"] = {"reports": int(r["cyclone"].nunique()), "gusts": len(r), "within_1_5_kt_percent": round(100 * float((d.abs() <= 1.5).mean()), 1), "within_3_kt_percent": round(100 * float((d.abs() <= 3).mean()), 1), "here_lower_by_more_than_3": int((d < -3).sum()), "here_higher_by_more_than_3": int((d > 3).sum()),
                          "both_archives_within_1_5_kt_percent": round(100 * float((d[r["evidence"].eq("both archives")].abs() <= 1.5).mean()), 1), "from_65_kt": {"gusts": int(r["report_gust_kt"].ge(65).sum()), "within_1_5_kt_percent": round(100 * float((d[r["report_gust_kt"].ge(65)].abs() <= 1.5).mean()), 1)}}
    (HOME / "review").mkdir(exist_ok=True)
    r.assign(date=r["date"].dt.strftime("%Y-%m-%d"), difference_kt=d.round(1)).to_csv(HOME / "review" / "storm-reports.csv", index=False)
    # 2 --- two archives
    y = p["date"].dt.year
    V["archives"] = {"days": len(p), "evidence_percent": (100 * p["evidence"].value_counts(normalize=True)).round(1).to_dict(), "both_by_year_percent": (100 * p["evidence"].eq("both archives").groupby(y).mean()).round(1).to_dict()}
    # 3 --- minutes
    s = pd.read_parquet(HOME / "data" / "shapes.parquet")
    V["minutes"] = {"gusts": len(s), "same_within_1_kt_percent": round(100 * float((s["gust_kt"] - s["reported_kt"]).abs().le(1).mean()), 1), "same_minute_percent": round(100 * float(s["minute_of_gust"].abs().le(1).mean()), 1)}
    # 4 --- witnesses
    strong = p[p["speed_kt"].ge(40)]
    c = pd.cut(strong["speed_kt"], [39.9, 50, 60, 70, 80, 100, 200], labels=["40 to 50", "50 to 60", "60 to 70", "70 to 80", "80 to 100", "over 100"])
    V["witness"] = {"without_percent": (100 * strong["doubtful"].groupby(c, observed=True).mean()).round(1).to_dict(), "gusts": strong.groupby(c, observed=True).size().to_dict(), "from_50_kt_percent": round(100 * float(strong.loc[strong["speed_kt"].ge(50), "doubtful"].mean()), 1), "strongest_reported_kt": float(p["speed_kt"].max()), "strongest_kept_kt": float(p.loc[~p["doubtful"], "speed_kt"].max())}
    # 5 --- instruments
    R = json.loads((DATA / "stations" / "index.json").read_text())["record"]
    slope = lambda v: dict(zip(("slope", "from", "to"), (round(10 * float(q), 2) for q in (lambda f: (f.slope, f.low_slope, f.high_slope))(stats.theilslopes(v, R["years"])))))
    V["instruments"] = {"airports": R["airports"], "changes": int(sum(R["changes"])), "knots_in_ten_years": {k: slope(R[k]) for k in ("reported", "adjusted", "two_minute")}, "ratio_1997_to_2004": round(float(np.mean(R["ratio"][:8])), 3), "ratio_2010_to_2016": round(float(np.mean(R["ratio"][13:20])), 3), "ratio_2024": R["ratio"][-1]}
    (HOME / "validation.json").write_text(json.dumps(V, indent=1, ensure_ascii=False, allow_nan=False), encoding="utf-8")
    words(V, r.assign(d=d))
    print(json.dumps(V, indent=1)[:3800])


def words(V, r):
    a, b, m, w, i = (V[k] for k in ("storm_reports", "archives", "minutes", "witness", "instruments"))
    top = r.sort_values("report_gust_kt", ascending=False).head(12)
    table = "\n".join(f"| {q.cyclone} | {q.icao} | {q.report_gust_kt} | {q.speed_kt:.0f} |" for q in top.itertuples())
    far = r[r["d"].abs() > 3].assign(z=lambda d: d["d"].abs()).sort_values("z", ascending=False)
    k, c = i["knots_in_ten_years"], json.loads((HOME / "cyclone-model.json").read_text())
    pc = lambda v: int(100 * v + 0.5)                                                       # like the page: half a percent goes up
    gaps = ", ".join(f"{a} {'kt and more' if b > 150 else f'to {b} kt'} {pc(v)}%" for a, b, _, v in c["gaps"])
    bands = "\n".join(f"| {a} {'kt and more' if b > 150 else f'to {b} kt'} | {n} | {pc(m)}% | {pc(lo)} to {pc(hi)}% |" for what, a, b, n, m, lo, hi in c["bands"] if what.startswith("gust"))
    (HOME / "VALIDATION.md").write_text(f"""# Gusts at airports: how well do they hold?

Made by `science/validate_station_wind.py`. Every number below is computed there and also in `validation.json`.

## Against the storm reports of the National Hurricane Center

The reports have tables of the strongest two-minute wind and gust at airports, put together by people. They were not used here.
{a['gusts']} gusts of 34 knots and more in {a['reports']} reports could be read without doubt. {a['within_1_5_kt_percent']}% are the same within 1.5 knots,
{a['within_3_kt_percent']}% within 3. Of the {a['from_65_kt']['gusts']} gusts of 65 knots and more it is {a['from_65_kt']['within_1_5_kt_percent']}%. Here {a['here_lower_by_more_than_3']} are lower by more than 3 knots and {a['here_higher_by_more_than_3']} higher.
Reasons seen: the day here ends at midnight local standard time and the gust came on the day before or after, when the center was more
than 300 km away; the daily archive has a gap and the coded report does not hold the strongest gust; the report used incomplete data.
All comparisons: `review/storm-reports.csv`. The strongest ones:

| Storm | Airport | Report, kt | Here, kt |
|---|---|---|---|
{table}

The {len(far)} that differ by more than 3 knots have not been looked at one by one.

## The two archives of NOAA against each other

Of {b['days']:,} days with a gust of 30 knots and more, {b['evidence_percent']['both archives']}% have the same gust in the daily archive and in the coded
reports. The two come from the same instrument, so this tests the transmission and the reading, not the instrument.

## Against one-minute data

For {m['gusts']:,} gusts of 50 knots and more the one-minute data were read. Only those whose strongest minute is within 3 knots of the gust
were kept; of them {m['same_within_1_kt_percent']}% agree within 1 knot and {m['same_minute_percent']}% within one minute.

## What the witness rule takes out

Share of gusts without any sign outside the instrument, by strength: {', '.join(f'{k} kt {v}%' for k, v in w['without_percent'].items())}.
The strongest value in the archives is {w['strongest_reported_kt']:.0f} knots, the strongest that is kept {w['strongest_kept_kt']:.0f} (Lake Charles, Hurricane Laura). Among the gusts taken out there are
surely some real ones, above all at passes and on coasts without a neighbor, and in small downbursts that nobody reported.

## Instruments

Mean yearly maximum of {i['airports']} airports with at least 27 years, in knots in ten years (Sen's slope, 95% interval):
as reported {k['reported']['slope']} ({k['reported']['from']} to {k['reported']['to']}), two-minute wind {k['two_minute']['slope']} ({k['two_minute']['from']} to {k['two_minute']['to']}), adjusted {k['adjusted']['slope']} ({k['adjusted']['from']} to {k['adjusted']['to']}).
The adjustment uses the ratio of gust to two-minute wind on windy days, not the yearly maxima. That the trend of the maxima disappears
with it is therefore a test, although not an independent one: both use the two-minute wind as the steady measure.

## The wind model of the website against airports in tropical cyclones

{c['passages']} passages of {c['storms']} storms at {c['airports']} airports in which the model has gusts of {c['from_kt']} knots or more over open water, without a gap in the record.
Another {c['lost']} are left out because of a gap or because no gust is on record. Airports measured {pc(c['ratio'][0])}% of the modeled gust (median; 95% interval {pc(c['ratio_interval'][0])} to {pc(c['ratio_interval'][1])}%, whole storms
drawn again), half of them between {pc(c['ratio'][1])} and {pc(c['ratio'][2])}%. With the share from the storms of even years, {pc(c['test']['share'])}%, the model misses the gusts of odd years
typically by {c['test']['typical_miss_kt']} knots ({pc(c['test']['typical_miss'])}%); saying the usual gust every time would miss by {c['test']['typical_miss_without_model_kt']}. The wind came from {-c['turn'][0]:.0f} degrees further to the left than in the
model (95% interval {-c['turn_interval'][1]:.0f} to {-c['turn_interval'][0]:.0f}), which is more inflow, as one expects over rough ground. {pc(c['late_within_3'])}% of the gusts came within three hours of the modeled peak.

| Modeled gust | Passages | Median share | Middle half |
|---|---|---|---|
{bands}

**Gaps.** Share of the passages without any wind on record for three hours or more around the peak, by the modeled gust: {gaps}. So the
yearly maxima of airports on hurricane coasts lack some of the strongest gusts, and extremes computed from them are too low. `cyclones` says where.
""", encoding="utf-8")


if __name__ == "__main__":
    main()
