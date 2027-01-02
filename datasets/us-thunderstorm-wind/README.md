# A quality-controlled database of severe thunderstorm wind reports in the United States, 1955 to 2026

Version 0.9.0, a release candidate. **Not published yet and without a DOI.** What is still open stands at the end.

594,070 reports. The wind list of the Storm Prediction Center (SPC) and NOAA's Storm Events hold mostly the same reports. Here they are paired one by one, so nothing counts twice. Measured and estimated speeds are kept apart, times of 1992 and 2004 are put right, speeds typed in the wrong unit are corrected, and every change is listed with its old value.

**A report is not a wind measurement.** 55,567 of them, 9%, name a measured gust.

## Files

In `data/`, as Parquet. The package for DesignSafe has the same tables as CSV.

| Table | Rows | One row is |
|---|---|---|
| `reports` | 594,070 | a report: when, where, how strong, who says so, what it did, and what else was near |
| `narratives` | 417,463 | the text of the weather office for a report |
| `corrections` | 12,533 | a change: old value, new value, rule, reason |

| Document | |
|---|---|
| [DATA_DICTIONARY.csv](DATA_DICTIONARY.csv), [FLAGS.csv](FLAGS.csv) | every column with its unit and meaning; every quality flag |
| [METHODOLOGY.md](METHODOLOGY.md) | how it is made |
| [VALIDATION.md](VALIDATION.md) | tests against information that was not used |
| [RELATED.md](RELATED.md) | other datasets, and what is different here |
| [SOURCES.json](SOURCES.json) | every original file: address, date, license, SHA-256 |
| [LICENSE.md](LICENSE.md), [CITATION.cff](CITATION.cff), [CHANGELOG.md](CHANGELOG.md) | |
| `examples/` | a Jupyter notebook and a MATLAB script |
| `review/airports.csv` | the single gusts of the tests against airports |

## Use it

```python
import pandas as pd
d = pd.read_parquet("https://abidhasan17.github.io/Natural_Hazards/datasets/us-thunderstorm-wind/data/reports.parquet")
d = d[d.speed_kind == "measured gust"]
d = d[~d.repeats & (d.cyclone_id == "") & ~(d.tornado_km <= 5)]      # one report each, no hurricanes, nothing beside a tornado
```

```matlab
websave("reports.parquet", "https://abidhasan17.github.io/Natural_Hazards/datasets/us-thunderstorm-wind/data/reports.parquet");
d = parquetread("reports.parquet");
d = d(d.speed_kind == "measured gust" & ~d.repeats & d.cyclone_id == "" & ~(d.tornado_km <= 5), :);
```

`join` is also the name of a method of pandas: write `d["join"]`, not `d.join`.

## Read this first

1. **For anything about wind speeds use measured gusts only.** People overestimate wind, and two thirds of the estimated speeds are exactly 50 or 52 knots, the limit of a warning.
2. **Not for design wind speeds.** Reports begin at 50 knots or at damage, and no station is read every time. For extremes use a record that has every day, such as `datasets/station-wind`.
3. **The number of reports follows people, not wind.** It grew from about 10,000 in the 1960s to 161,000 in the 2010s. Of the reports of 50 knots and more since 2006, 1% were measured in Maine and 88% in Utah.
4. **No speed does not mean weak wind.** 117,978 reports only say that something was damaged, all before 2006.
5. **Instruments differ.** Height, averaging time and surroundings are not in the sources. Of the measured gusts of 2007 a quarter came from airports and 29% from mesonets, in 2025 a quarter and half.
6. **2026 is provisional.** The SPC list ends with 2025; for 2026 there is Storm Events alone, and it will still change.

## What is still open before it is published

- Authors, affiliation and license have to be decided by the people who publish it.
- The search for comparable datasets in [RELATED.md](RELATED.md) has to be finished.
- Measured gusts of more than 100 knots (flag V4) should be looked at by a person, one by one.
