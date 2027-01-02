# An integrated, quality-controlled database of tornadoes in the United States, 1950 to 2026

Version 0.9.0, a release candidate. **Not published yet and without a DOI.** What is still open stands at the end.

74,605 tornadoes. The lists of the Storm Prediction Center and of NOAA's Storm Events are joined tornado by tornado, with surveyed track lines, the texts of the weather offices, a probability for every join, quality flags, and a record of every correction. Both original values are kept wherever the two lists differ.

## Files

In `data/`, as Parquet. The package for DesignSafe has the same tables as CSV, and the tracks as GeoJSON.

| Table | Rows | One row is |
|---|---|---|
| `tornadoes` | 74,605 | a tornado, 64 columns |
| `segments` | 81,788 | a piece of a tornado in one county, as in Storm Events, with how it was joined |
| `tracks` | 74,605 | its line: surveyed where possible, and as listed |
| `spc_lines` | 73,458 | a line of the SPC list, unchanged |
| `survey_lines` | 13,128 | a line drawn by surveyors |
| `narratives` | 81,788 | the text for a piece |
| `episodes` | 14,143 | the text for an episode |
| `fatalities` | 2,840 | a person killed: age, sex, kind of place (since 1996) |
| `corrections` | 670 | a change: old value, new value, rule, reason |

| Document | |
|---|---|
| [DATA_DICTIONARY.csv](DATA_DICTIONARY.csv), [FLAGS.csv](FLAGS.csv) | every column with its unit and meaning; every quality flag |
| [METHODOLOGY.md](METHODOLOGY.md) | how it is made |
| [VALIDATION.md](VALIDATION.md) | tests against information that was not used |
| [RELATED.md](RELATED.md) | other datasets, and what is different here |
| [SOURCES.json](SOURCES.json) | every original file: address, date, license, SHA-256 |
| [LICENSE.md](LICENSE.md), [CITATION.cff](CITATION.cff), [CHANGELOG.md](CHANGELOG.md) | |
| `examples/` | a Jupyter notebook and a MATLAB script |
| `review/joins_to_judge.csv` | 200 joins for a person to judge |

## Use it

```python
import pandas as pd
t = pd.read_parquet("https://abidhasan17.github.io/Natural_Hazards/datasets/us-tornado/data/tornadoes.parquet")
strong = t[(t.rating >= 2) & ~t.flags.str.contains("R2")]      # without ratings that were estimated from loss and length
```

```matlab
websave("tornadoes.parquet", "https://abidhasan17.github.io/Natural_Hazards/datasets/us-tornado/data/tornadoes.parquet");
t = parquetread("tornadoes.parquet");
strong = t(t.rating >= 2 & ~contains(t.flags, "R2"), :);
```

`join` is also the name of a method of pandas: write `t["join"]`, not `t.join`.

## Read this first

1. **Ratings and winds are judgments from damage.** No instrument measured them. Do not use `wind_mph` to test a model of tornado winds as if it were an observation.
2. **An empty field means that nobody wrote a number down.** It does not mean zero. `*_status` says why it is empty.
3. **The record is not homogeneous.** Counts, ratings and widths changed with people, radar and rules. A trend in reports is not a trend in tornadoes. [METHODOLOGY.md](METHODOLOGY.md), 10, has the breaks.
4. **Flags are there to be used.** Leave out R2 for strength, W2 for width, P3 for maps, J3 for texts.
5. **2026 is provisional.** The SPC list ends with 2025; for 2026 there is Storm Events alone, through September, and it will still change.

## What is still open before it is published

- A person who knows tornado records should judge the joins in `review/joins_to_judge.csv`.
- Authors, affiliation and license have to be decided by the people who publish it.
- The files of the Tornado Archive, the closest relative, have to be compared by a person ([RELATED.md](RELATED.md)). The repositories have been searched.
