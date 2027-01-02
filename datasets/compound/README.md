# Hazards by county and day, United States, 1996 to 2025

Version 0.9.0. **Not published yet and without a DOI.** Made for one question: which hazards come together, more often than place and season alone explain? The [page on compound hazards](https://abidhasan17.github.io/Natural_Hazards/#compound) asks it, and so does `science/together.py`.

`data/county_days.parquet`: one row for each county and day with at least one of twelve hazards in NOAA's Storm Events, 1,281,106 rows. Columns: [DATA_DICTIONARY.csv](DATA_DICTIONARY.csv).

```python
import pandas as pd
t = pd.read_parquet("https://abidhasan17.github.io/Natural_Hazards/datasets/compound/data/county_days.parquet")
tornado, flash_flood = t.hazards & 1 > 0, t.hazards & 8 > 0
print((tornado & flash_flood).sum(), "counties and days with both")
```

## How it is made

`science/compound.py` reads the event files of Storm Events (1,366,598 reports of 1996 to 2025).

1. **Hazards.** Event types are put together: high wind holds High Wind and Strong Wind; tropical cyclone holds Hurricane and Tropical Storm; coastal flood holds Storm Surge/Tide and Coastal Flood; snow storm holds Heavy Snow, Blizzard, Winter Storm and Lake-Effect Snow; heat holds Heat and Excessive Heat. Hail counts from one inch on.
2. **Counties.** 63.4% of the reports name a county. The others name a forecast zone. Zones were laid over the counties with their outlines of today from api.weather.gov (`science/zones.py`): a zone counts for a county if it covers at least a tenth of it, or if at least half of the zone lies in it. That places 31.9%. Zones that no longer exist were matched by name (2.9%). 1.8% could not be placed and are left out.
3. **Days.** Every day from begin to end, at most 15, in local standard time as the reports give it.

## Seen and usual

A case is a county and a day with hazard A. *Seen* is the number of cases with hazard B in the same county within some days. *Usual* is what the same county and calendar day had in the other years, on average. The ratio of the two says how much more often than place and season would bring it. Its 95% interval draws whole years again 2,000 times. It is an association, not a cause.

## What can mislead

- Reports grew over the years, and offices differ. Some write one entry for a hurricane, others one for each county.
- A hazard across the county line is missed, and a large county meets more than a small one.
- Two reports can describe one thing, such as a tornado whose wind damage was reported too.
- What nobody reported is not here.

## Related

Searched on 2 January 2027 at Crossref and DataCite. Nielsen and Schumacher 2021, [doi:10.17603/ds2-1vwk-rp47](https://doi.org/10.17603/ds2-1vwk-rp47), have all tornado and flash flood *warnings* that overlapped; here it is reports, of twelve hazards. Liao and Walls 2024, [doi:10.7910/DVN/CIZ377](https://doi.org/10.7910/DVN/CIZ377), have losses by kind of hazard, county and *month*; here it is days. The county table of the Spatial Hazard Events and Losses Database (SHELDUS) was not looked at, because it is not open.

## Sources and license

NOAA National Centers for Environmental Information, Storm Events Database. NOAA National Weather Service, forecast zones. U.S. Census Bureau, counties (package us-atlas). All in the public domain. The license of what was added here is not decided yet; proposed is CC BY 4.0.
