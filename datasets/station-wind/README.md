# Measured gusts at 469 airports of the United States, 1997 to 2024

Version 0.10.0, a release candidate. **Not published yet and without a DOI.** What is still open stands at the end.

The strongest gust of every day with 30 knots or more: when, from where, in what kind of storm, and whether it can be believed. Made for extreme value analysis, for the comparison of thunderstorm wind with other wind, and for teaching both.

**These are not design wind speeds.** They are single records of up to 28 years, not corrected for height, terrain or averaging time.

## Files

In `data/`, as Parquet. The package for an archive has the same tables as CSV.

| Table | One row is |
|---|---|
| `peaks` | a day with a gust of 30 knots or more at an airport: gust as reported and adjusted, time, direction, kind of storm, evidence, witnesses |
| `stations` | an airport |
| `years` | a year at an airport, and whether it is complete |
| `instruments` | a span of time with the same instrument, and the factor for its gusts |
| `shapes` | a gust of 50 knots or more with its minutes: gust factors, rise, fall, turn of the wind |
| `minutes` | a minute within an hour of such a gust: two-minute mean and strongest seconds, each with direction |
| `cyclones` | a tropical cyclone that came within 300 km of an airport: strongest gust measured with time, direction, distance and side of the storm, gaps in the record, and the wind of a parametric model |
| `hourly` | hours with the same month, direction and speed, for wind roses and distributions |

| Document | |
|---|---|
| [DATA_DICTIONARY.csv](DATA_DICTIONARY.csv) | every column with its unit and meaning |
| [METHODOLOGY.md](METHODOLOGY.md) | how it is made |
| [VALIDATION.md](VALIDATION.md) | tests against information that was not used |
| [RELATED.md](RELATED.md) | other datasets, and what is different here |
| [SOURCES.json](SOURCES.json) | where everything came from |
| [LICENSE.md](LICENSE.md), [CITATION.cff](CITATION.cff), [CHANGELOG.md](CHANGELOG.md) | |
| `review/storm-reports.csv` | every gust compared with a report of the Hurricane Center |

## Use it

```python
import pandas as pd
home = "https://abidhasan17.github.io/Natural_Hazards/datasets/station-wind/data/"
p, y = pd.read_parquet(home + "peaks.parquet"), pd.read_parquet(home + "years.parquet")
p = p[~p.doubtful].assign(year=p.date.dt.year).merge(y[y.complete], on=["icao", "year"])      # believable gusts, complete years
maxima = p.groupby(["icao", "year"]).adjusted_kt.max()
```

```matlab
websave("peaks.parquet", "https://abidhasan17.github.io/Natural_Hazards/datasets/station-wind/data/peaks.parquet");
p = parquetread("peaks.parquet");
p = p(~p.doubtful & p.icao == "KOKC", :);
```

Fits, return levels and intervals: `science/extremes.py` and `science/extremes.m`, or the [page on wind engineering](https://abidhasan17.github.io/Natural_Hazards/#engineering), which writes the program for your airport.

## Read this first

1. **Leave out `doubtful`.** Among gusts over 100 knots nearly all are broken sensors, and both archives of NOAA repeat them.
2. **Use `adjusted_kt` to compare years.** The sensors changed twice. As reported, yearly maxima rise by 2.5 knots in ten years, and that rise is the instruments.
3. **Count only complete years** (`years.complete`), or a missing storm season looks like a calm one.
4. **"Large-scale" means everything else.** It also holds dry downbursts, and thunderstorms whose thunder was not reported at the airport.
5. **Since 2014 some of the strongest thunderstorm gusts are missing** at the source: a quality check inside the instruments removes them (Cook 2023).
6. **In `cyclones`, look at `hours_without_wind`.** In the strongest storms power and instruments fail, often before the peak. From 3 hours on, the strongest gust may be missing.
7. **In `shapes`, use only `in_sample` for statistics.** The others were added because they are the strongest of their airport.

## What is still open before it is published

- Height and surroundings of each instrument. Cook (2022, 10.1002/wea.4131) has classified the shelter of 864 stations; whether his classes can be joined has to be asked.
- The witness rule takes out some real gusts. A person who knows airport records should look at a sample.
- Authors, license and DOI.
