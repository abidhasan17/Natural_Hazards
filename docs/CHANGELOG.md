# Changelog of the platform

Newest first. F and M numbers are the findings in [AUDIT.md](AUDIT.md). Datasets have their own version history.

## 2 January 2027: the forecast runs

- `.github/workflows/forecast.yml` makes a new forecast every six hours and grades the days that are over. The page `#forecast` shows the newest one from the branch `forecast` instead of the example.

## 2 January 2027, stage 9: the weather model around an event

**New**

- "The weather model at that hour" in the air part of every American tornado and every day with thunderstorm wind since 2014, of Canadian tornadoes in the south, and on the pages of hurricanes that came ashore in the contiguous United States since then. Maps of 3 km cells with the track on them: energy for updrafts and what holds them down, helicity, wind shear, temperature, dewpoint and radar echo; for hurricanes wind, gusts, pressure and radar echo. A table gives the values at the spot and around it, where the model has no rain.
- The browser reads the analyses of NOAA's model HRRR straight from the open archive at Amazon, only the fields that are needed (about 1 MB each), and only after a click. The reader (`assets/js/lab/grib.js`) was compared with ecCodes of ECMWF: twelve fields of 2015 to 2021 with 1.9 million numbers each, and not one differs.
- `science/hrrr_landfalls.mjs`: at ten landfalls the strongest wind of the analysis was 49 to 97% of the best track's, 67% in the middle. The page says so.

## 2 January 2027, stage 8: hurricanes at airports, and a test of the wind model

**New**

- "What airports measured" on the page of every tropical cyclone since 1997 that came near American airports (146 storms, 1,816 passages): strongest gusts beside those of the page's wind model, and any airport minute by minute, live from the archive in Iowa, with the model drawn over it. The sliders of the model move the dots, so one can see what fits. The gusts can also be shown on the chart of the track.
- Table `cyclones` in `datasets/station-wind` (version 0.10.0) with all 3,392 passages of 179 storms, made by `science/cyclone_gusts.py`.

**Found on the way**

- Airports measured 82% of the gust that the model gives for open water (95% interval 81 to 84%), whatever the distance from the center and the years. With that share the model typically misses a gust by 5.9 knots, 11%, in storms that were not used to find it. Always saying the usual gust would miss by 7.8 knots: the model helps, but not by much at a single airport.
- The wind came from 7° further inward than in the model (5 to 11°). Its inflow was measured over the sea; over land there is more.
- The stronger the wind, the more often it is missing. With 50 to 60 knots in the model 12% of the passages have no wind on record for three hours or more around the peak, with more than 80 knots 56%. So yearly maxima of airports on hurricane coasts are too low. The page on wind engineering now names these storms for each airport, and `hours_without_wind` in the table says how long the gap was.

**Corrected**

- Twelve real gusts near tropical cyclones were marked as doubtful, among them 89 knots at Marianna in Hurricane Michael, which the National Hurricane Center lists, too. The daily archive ended before them, and the rule took the calm part of the day for the whole.

## 2 January 2027, stage 7: a report for any address, and a recount every month

**New**

- A job on GitHub (`.github/workflows/recount.yml`) counts all lists again on the fourth of every month and puts the result on the page "Checked against the source". An agency that does not answer keeps its last result, with its date. If one is silent, or a list agrees clearly less than before, the run ends red and GitHub writes to the owner.
- People along a tornado track on "What stands there today": census of 2020, and of 2010 for tornadoes of 2005 to 2014, by the share of each block that the path covers. Checked with exact areas: 23,162 people for Moore 2013, the page says 23,000.
- Every repository that registers at DataCite was searched for similar datasets, and `RELATED.md` of all datasets rewritten. Most important: Elnahla, Guo and Wu published a larger set of airport wind events by kind of storm at DesignSafe on 31 December 2026. `datasets/station-wind` says so at the top.
- Publishing is prepared: `docs/PUBLISHING.md` has the steps, `science/publish.py` puts names, ORCID and license into all documents, makes the packages and the answers for the upload form, and later writes the DOI everywhere. It publishes nothing by itself.
- `checks/recount.py` tells entries that an agency has added since from entries that are missing here, and finds the lists of the Storm Prediction Center when their address changes with the year.

- Page `#address`: type a town, an address or a position, or click the map. All nine hazards for that place: what came near, how strong it was, how often, with a figure by year, the strongest events, and what the record cannot tell. Prints on white paper, saves all events as CSV, and its address in the browser brings the same report back.
  - Hurricanes within 100 km, tornadoes, measured gusts and large fires within a distance you choose, earthquakes by the shaking calculated for the place, tsunamis by heights on record within 25 km, volcanoes within 200 km, floods and winter storms by days in the county, compared with all other counties.
  - The chance of a tornado gust at a point, and the 50-year gust of the nearest airport.
- `pipeline/near.py` makes three compact files for it: 48,882 measured gusts, 18,663 heights of tsunamis, and the days of twelve hazards in 3,216 counties.
- The two tools "Check a site" now use the same calculation (`assets/js/lab/near.js`), with the same results as before. Tests compare it with Shapely and with the full datasets.
- Every page prints dark on white now.
- "Check a site" gives a 95% interval with its rates (AUDIT, M3).

**Corrected:** nine fires of 1917 to 1974 were called "Uknown" or "Unknown001", a slip in the source. They count as unnamed.

## 2 January 2027, stage 6: the second and the third dataset

**New**

- `datasets/tornado-wind-benchmark`: a test for wind models of moving tornadoes without going in a circle. 1,180 tornadoes with what a model may know; against it 153 passes at airport instruments with one-minute records, 5,425 fallen trees with their direction, and 49,464 places of damage that set neither rating nor width. Half for tuning, half for scoring. `science/benchmark_score.py` scores any model, `science/benchmark_directions.m` does the test with the trees in MATLAB. Notebook, MATLAB script, tests.

**Found on the way**

- Right of the track trees fell with the motion and about 30° inward, whatever the rating. Left of it, in weak tornadoes, they also fell with the motion and somewhat to the left, so outward. In EF3 and stronger ones they fell to all sides there, on average 40° inward.
- The website's own tornado model follows the trees no better than a plain wind along the track (difference of the mean cosine -0.017, 95% -0.035 to +0.002). More inflow than its 30° helps a little (+0.015, +0.007 to +0.022). The model was left as it is; see question 25 in REVIEW.
- Inside the path of six surveyed tornadoes its strongest gust was 4.4 m/s above the measured one on average.

**Also new**

- `datasets/us-thunderstorm-wind` is complete as a release candidate: read me, method, related datasets, license, citation, versions, dictionary of all 52 columns, flags, sources with hashes, a notebook and a MATLAB script. `python science/package.py us-thunderstorm-wind` makes the package for an archive, 95 MB zipped.
- Tests for it: reports counted once, every change listed, times and places sound, two known events, and the same numbers in the documents as in the data.

## 2 January 2027, stage 5: compound hazards

**New**

- Page `#compound`: twelve hazards against each other, by how much more often than usual they come to the same county within a day; any two of them with your own window in days, years, months and state, with months, years, map, days, all cases as a file and a Python program; tropical cyclones with their counties of wind, rain flood, coastal flood and tornadoes; ice storms and wildfires with the gusts measured at airports after them; which earthquakes make a tsunami.
- `datasets/compound`: hazards by county and day, 1996 to 2025, 1,281,106 rows. Forecast zones are laid over counties.
- `science/together.py`: the same question outside the browser. Tests compare page, program and summary, and check a made-up case with a known answer.
- Losses in prices of 2024 beside the original amounts: in all tables of the library (columns ending in `_usd2024`), on the pages of events, and in the rankings of the costliest events. `pipeline/prices.py` reads the consumer price index and checks it against seven published yearly means. Eruptions of more than a year get no second amount.
- "What stands there today" on every tornado page: buildings of the open Overture map along the track, within the recorded width and by class of the model wind, on the map and as CSV. Not the buildings of that day and not a list of damage.

**Measured for it:** 8,889 tornadoes since 2007 have a surveyed line and two recorded places. The straight line between the places lies 107 m from the surveyed one on average (median), 447 m for one in ten, and more on long paths. Until September 2006 all places were kept in whole minutes of arc.

**Found on the way:** after ice storms strong gusts are not more frequent than usual for the season (30 knots and more: 0.86 times, 95% 0.73 to 1.03), but they come in a third of all cases.

## 2 January 2027, stage 4: the air around an event

**New**

- On every tornado page and every day page of thunderstorm wind: "The air around it". On a click the page asks the archive of Iowa State University (Iowa Environmental Mesonet) for the airports within 130 km and the last weather balloons. Wind, direction, temperature and pressure on one clock with the event, minute by minute where such data exist; where cold air of the storm arrived; temperature and wind with height, buoyancy, inhibition, cloud base, shear and helicity. The page says each time that a wind measured near a tornado is not its vortex.
- Research package of an event as one ZIP file: record, track, all reports, balloon, sources with the addresses that were asked, and programs in Python and MATLAB that draw it.
- `data/airports.json` (3,537 places) and `data/balloons.json` (176 places whose soundings are in the archive), made by `pipeline/observers.py`.
- Tests compare the values from the balloon with MetPy for 16 soundings of 1966 to 2021: cloud base, shear and helicity equal, buoyancy within 1% in the middle case.

**Not done:** HRRR and ERA5 fields, hurricanes. See ROADMAP.

## 2 January 2027, stage 3: wind engineering

**New**

- Page `#engineering`: for each of 469 airports the strongest gust of every year by kind of storm, return levels with intervals and a test of the fit (Gumbel, GEV, Gumbel of the squared speed, peaks over a threshold with an exponential or generalized Pareto distribution, each kind of storm by itself and together), the same data by all methods side by side, wind rose, speeds with a Weibull distribution, wind by month and hour.
- The shape of 6,288 strong gusts minute by minute: gust factors over 2, 10 and 60 minutes, rise, fall, time near the peak, turn of the wind, by kind of storm; single gusts of each airport to look at.
- Tornadoes: forward speed, time to pass over a point, length and width by rating. Thunderstorms, large-scale wind, tropical cyclones and tornadoes side by side.
- `datasets/station-wind`, version 0.9.0, with dictionary, method, validation, sources. False gusts are found by witnesses outside the instrument; changes of the sensors are measured and adjusted.
- `science/extremes.py` and `.m`: the same analyses outside the browser, compared with the page by tests.
- Every figure on that page can be taken as SVG, PDF, PNG and CSV.

**Found on the way**

- As reported, yearly maxima rise by 2.5 knots in ten years. The two-minute wind does not. The rise comes from two changes of the sensors, in 2005 to 2009 and from 2018 on (F14).
- Of the gusts over 100 knots in NOAA's archives 99.9% have nothing that speaks for them (F15).

**Unchanged:** all other pages.

## 2 January 2027, stage 2: research workbench, dataset library, methodology

**Corrected on the website**

- Wind reports of 2004 outside Central time begin an hour or two earlier or later than before: 5,352 reports. The list of the Storm Prediction Center has local time there as if it were Central time (F11).
- 640 speeds typed in miles per hour instead of knots are corrected, up from 112 (F13).
- On 32 days more deaths or injuries by thunderstorm wind, because Storm Events knows more than the other list.
- The day page of 25 October 2004 is gone: its only report belongs to the day before.

**New**

- Research workbench (`#workbench`): select events of any table by time, place, strength, kind of number and quality flags; years, months, hours, distributions, two quantities, map, single events side by side; two selections against each other; every mean with an interval that allows for clusters; changes in reporting marked in the figure. Figures as SVG, PDF and PNG on white paper, events as CSV, Parquet and GeoJSON, the question as a link, as JSON, and as a program in Python, MATLAB and Jupyter.
- `science/workbench.py` and `.m`: the same analyses outside the browser. Tests compare page, Python and MATLAB code.
- `datasets/tables`: one compact table for each hazard, with `datasets/catalog.json`.
- `datasets/us-thunderstorm-wind`: all 594,070 reports of both American lists, paired, corrected and validated against airports. Version 0.9.0, documents to follow.
- Dataset library (`#datasets`), methodology (`#methods`), new navigation, research mode without the landscape.
- 20 more automatic tests.

**Unchanged:** all other pages and their addresses.

## 2 January 2027, stage 1: data infrastructure and the tornado database

**Corrected on the website**

- 546 tornadoes begin an hour earlier or later than before: 518 of 1993 to 1995, where the list of the Storm Prediction Center is off (F3), and 28 older ones whose time zone code we had read wrongly (F4).
- Nine tornadoes were counted twice, because Storm Events keeps some entries in an old and a corrected version. Eleven pieces that had hung on a neighbor are tornadoes of their own. 74,605 in all.
- 77 tornadoes have the right county pieces now. Two of 12 March 2006 in Illinois had swapped theirs.
- Four tornadoes have the damage that only the SPC list knows.
- `tornadoes-us.csv` has full precision, empty fields instead of zeros, limits of the loss classes, and quality flags (F1, F8).
- Places in Puerto Rico are no longer called counties. Times in Guam and Samoa are read rightly.

**New**

- `datasets/us-tornado`: the integrated tornado database, version 0.9.0, with dictionary, method, validation, sources with hashes, examples and a review sheet.
- Permanent numbers for tornadoes (`datasets/registry`). Addresses of pages do not change any more when the sources do; old ones and those of later pieces lead to the right page (F5).
- The linkage keeps its scores and second choices, and every join has a probability (F2).
- A record of all corrections (F7) and of all source files (M2).
- 51 automatic tests (M1).

**Unchanged:** the files the website reads, except for the values above; all other lists.
