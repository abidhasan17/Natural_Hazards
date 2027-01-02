# Natural Hazards Record

An open record of natural hazards for the wind engineering community. Pick a hazard, a year and an event, and see its path, wind field, satellite, radar and aerial pictures, losses and insurance, with the source of every number.

| Hazard | Where | Since | Entries |
|---|---|---|---|
| Hurricanes | worldwide | 1842 | 13,307 storms |
| Tornadoes | United States | 1950 | 74,605 |
| Tornadoes | Canada | 1980 to 2009, and 2017 on | 2,788 |
| Thunderstorm winds | United States | 1955 | 562,053 reports on 15,808 days |
| Floods | worldwide | 1985 | 5,494 |
| Floods in detail | United States | 1996 | 5,787 |
| Winter storms | United States, east of the Rockies | 1900 | 642 |
| Wildfires | United States | 1910 | 20,719 |
| Earthquakes | worldwide | 1900 | 15,502 |
| Tsunamis | worldwide | 1700 | 1,549 |
| Volcanic eruptions | worldwide | 1700 | 6,008 |

The lists were [counted again against their sources](https://abidhasan17.github.io/Natural_Hazards/#trust), and you can take each of them along as one plain table for Excel, Python or MATLAB.

## For research

- **[Research workbench](https://abidhasan17.github.io/Natural_Hazards/#workbench).** Ask any list your own question: which events, where (states, counties, a circle, an area of your own), when, how strong, measured or estimated, with or without doubtful entries. See years, months, hours, distributions, two quantities against each other, or a map, and two selections side by side. Every mean has an interval that allows for outbreaks, and every change in reporting is marked. Take the figure as SVG, PDF or PNG, the events as CSV, Parquet or GeoJSON, and the whole question as a Python program, a Jupyter notebook or a MATLAB script that finds the same numbers.
- **[Wind engineering](https://abidhasan17.github.io/Natural_Hazards/#engineering).** What instruments at 469 airports measured: yearly maxima by kind of storm, return levels with intervals, wind roses, and how gusts rise and fall in thunderstorms, large-scale wind and tropical cyclones. Not design wind speeds.
- **[Report for an address](https://abidhasan17.github.io/Natural_Hazards/#address).** All nine hazards for one place: what came near, how strong, how often. To print or to save.
- **[Compound hazards](https://abidhasan17.github.io/Natural_Hazards/#compound).** Which hazards reach the same county within a few days, more often than place and season alone explain? Ask about any two of twelve.
- **A test for tornado wind models.** [`datasets/tornado-wind-benchmark`](datasets/tornado-wind-benchmark/) holds models against airport instruments and fallen trees that they did not see.
- **[Dataset library](https://abidhasan17.github.io/Natural_Hazards/#datasets).** Full databases with quality flags, original values and a list of every correction: [tornadoes](datasets/us-tornado/README.md) since 1950, [measured gusts](datasets/station-wind/README.md) at airports since 1997 and thunderstorm wind reports since 1955. And one compact table for each hazard, described in one [catalog](datasets/catalog.json).
- **[Methodology](https://abidhasan17.github.io/Natural_Hazards/#methods).** How lists are joined and corrected, how each statistic is computed, and how all of it is tested.
- **Research mode**, at the top of every page, switches the landscape off.

What is planned, what was found wrong, and what needs the judgment of a researcher: [roadmap](docs/ROADMAP.md), [audit](docs/AUDIT.md), [questions](docs/REVIEW.md), [changelog](docs/CHANGELOG.md).

## Hurricanes

- **Every season since 1842.** 13,307 tropical cyclones from all basins, on one chart you pick a year from.
- **Season page.** All tracks on a map, a player, and a list you can sort by wind, pressure, landfall, ACE or damage.
- **Storm page.** Track with a moving wind field, contours of the highest wind, and an anemometer you can place anywhere: wind speed and direction through the storm, as 1-min, 10-min or 3-s gust, saved as CSV.
- **Pictures.** Infrared for almost every storm since 1980, NASA true color since 2000, NOAA aerial photos of the damage since 2005.
- **What airports measured.** For storms near the United States since 1997 the strongest gusts at airports beside the wind model of the page, minute by minute where you click, with a [test of the model](https://abidhasan17.github.io/Natural_Hazards/#methods) in 458 passages. For landfalls since 2014 also the wind of the weather model HRRR, which knows the land.
- **Losses and insurance.** Total cost, flood insurance claims, and single figures from official reports outside the United States.

## Tornadoes

- **Every American tornado since 1950.** More than 74,000, by year, state and rating, and the season moving across the country month by month.
- **Canada.** 2,788 tornadoes on the same kinds of pages, with surveyed tracks, winds and texts since 2017. A chart shows what the search for fallen trees in satellite pictures added.
- **Day page.** An outbreak played on a map, across the border too, with what the weather offices or survey teams wrote.
- **The air around it.** Airports nearby minute by minute and the last weather balloon, fetched live, with buoyancy, shear and helicity, and everything about the event in one file for research. Since 2014 also maps of the weather model HRRR for that hour, read from NOAA's archive in your browser.
- **Tornado page.** The track (for most recent tornadoes the line the surveyors drew), a model wind field that travels with it, and the gust, direction and pressure at any spot, with three vortex models you can adjust. Survey text, victims by place, losses.
- **Damage points.** Every building and tree the National Weather Service or the Northern Tornadoes Project surveyed, with its degree of damage, wind and photo, beside the gust the model has at the same place. Saved as CSV.
- **Radar.** For tornadoes since 1991 the page reads the original NEXRAD files from NOAA's archive in your browser: velocity, reflectivity and debris, scan by scan, with the rotation measured at the tornado.
- **Pictures.** Aerial photos and satellite pairs of the damage path (for 86 Canadian tornadoes the photo lies under the track on the chart, down to single trees), and every clear Landsat and Sentinel-2 pass since 2013.
- **A tornado passes a house.** The wind model drawn from the ground at true scale. Parts of the house fail at the winds of the Enhanced Fujita scale, listed beside the winds surveyors gave for 37,867 real houses.

## Simulations you can play with

One on every hazard page, solved in the browser while you watch. You set the size, the strength and the ground, and see what changes.

- **Hurricane.** Strength, size, reach, forward speed, and what it moves over: open sea, farmland, a town, a forest. Wind at a gauge you put anywhere, with height, and across the path.
- **Tornado.** Size, wind, forward speed, swirl and ground, in a chamber like those of the laboratories.
- **Downburst.** Size, cold, cloud base, duration and ground, with the roll at the front.
- **Flood.** A river to turn up, a dam to let go, levees to raise and cut.
- **Tsunami.** Height and length of the wave, a seawall and trees in front of a town.
- **Wildfire.** Light it, turn the wind, cut a break, drop water.
- **Earthquake.** Waves caught in an old lake bed, and which towers answer.
- **Volcano.** Three kinds of lava, walls to turn it, ash in the wind.
- **Drifting snow.** Put up a snow fence and see whether the road stays open.

Below each picture, *How it works, and what it leaves out* names the equations, the papers and what the tests gave.

## State of the art

Every hazard page ends its statistics with recent research: field work, laboratories, computer models, data and design, 159 papers in all, each with what it found in one line, and three questions that are still open. `pipeline/research.py` compares every title, first author and year with the Crossref record of the DOI and stops if one does not match.

## The other seven hazards

Each has a chart to pick a year from, a map you can play through the years, a page for every year and every event, statistics, records, losses, and one thing to try out:

- **Thunderstorm winds.** Every report since 1955, measured gusts, radar. *Try:* a downburst passes a building, with the wind against height and against time beside an ordinary wind.
- **Floods.** Worldwide with the land they reached, the people who had to leave, the cyclone that brought them, and satellite pictures in which water is blue. In the United States also what the weather offices wrote, the counties hit, and what flood insurance paid there. *Try:* what a foot of water does to a house, from 178,096 insurance claims.
- **Winter storms.** NOAA's snowfall index since 1900, ice storms since 1996. *Try:* ice and wind on a power line.
- **Wildfires.** Outlines of the fires, measured gusts of the first two days, daily satellite pictures with the burning spots. *Try:* a fire driven by the wind toward a town.
- **Earthquakes.** Lines of equal shaking, felt reports, people exposed and aftershocks, read live from USGS. *Try:* which of three buildings the ground picks.
- **Tsunamis.** Heights on shore and the wave crossing the real seafloor. *Try:* start a wave anywhere.
- **Volcanic eruptions.** Every eruption since 1700, ash and sulfur dioxide from space. *Try:* where the wind takes the ash.

**Check a site** lists every hurricane or tornado that came near a place, and how often that happens.

## In pictures

[Ten graphics](https://abidhasan17.github.io/Natural_Hazards/#pictures) that say one thing each: which disasters cost the most, why one tornado in 22 makes 85% of the deaths, where people die, at what hour, and how hard the wind pushes on a door. Every graphic and every chart of the site can be saved as a picture with its source on it, and its numbers as CSV. The hazard pages have pie charts for the shares: who started the fires, where people were killed, what brought the water.

## The next ten days

[A forecast](https://abidhasan17.github.io/Natural_Hazards/#forecast) of rain, snow, storms and severe wind for the United States, made from two open AI weather models: HRRR-Cast of NOAA (18 forecasts side by side, 3 km, two days) and AIFS ENS of ECMWF (51 forecasts, 28 km, ten days). It is an experiment, not a warning service.

- **The models are corrected with past weather.** What they said was compared with what fell at 1,967 towns, blew at 2,714 airports and stood on the radar. That turns the share of forecasts with rain into a chance of rain.
- **Your place.** Type a town or use your location: the next two days in steps of three hours, ten days in a table, the official warnings in force, and what is on record there.
- **It is graded in public.** Every evening's forecast is kept as it was shown. When its days are over, `forecast_grade.py` compares it with radar, gauges, the snowfall analysis, airports and storm reports, and the page shows the marks, good or bad.

Google's WeatherNext is not used, because its terms do not allow showing its forecasts on a public page.

## As an app

The site [installs on phones and computers](https://abidhasan17.github.io/Natural_Hazards/#app) like any other app. It gets its own icon and window and opens without a network: the pages you saw last, and every hazard you choose to keep, from 0.3 MB for the tornadoes of Canada to 16 MB for those of the United States. What agencies serve live (NASA's daily pictures, radar, damage points, shaking) still needs a network.

An app made of this record has to stay free and without ads: the Canadian tornadoes since 2017 are licensed for non-commercial use only.

## The fjord behind the pages

Every page stands in front of the Geirangerfjord in Norway. Each hazard has its own view, weather and light: morning over the bend for hurricanes, snow for winter storms, a low evening sun for wildfires. The pointer is a cloud, and *Night storm* at the top turns day into a night with rain and lightning.

- **The land is real.** Its shape comes from the Norwegian elevation model, its colors, forest and snow from a cloudless Sentinel-2 picture of July 2021.
- **The pictures are computed.** Each view is path traced in Blender: light is followed from the sun and the sky through single leaves, off the rock and over the water. What is finer than the data is invented: the kinds and places of the trees, cracks in the rock, clouds, and the snow of the winter view. Houses, roads and ships are missing. The sun stands only where it can at 62° north.
- **They move.** Sunlight, sky light, lightning, distances and the mirror image in the water are separate pictures that the browser adds up. So clouds throw shadows, waves bend the mirror image, and scrolling flies from view to view through fog.
- **They step back.** A view is loaded when you get to it: 0.7 to 1.6 MB on a large screen, about 0.2 MB on a phone, which gets an upright part of the picture. It begins with one million pixels a picture and gets more only if the machine keeps up with the screen. While you scroll, and while a map or a simulation moves, it rests. *Hold it still* at the bottom of every page stops it, and so does a system that asks for less motion. A browser without hardware acceleration shows still pictures.

## Look at it on your computer

The site is plain HTML, CSS and JavaScript. There is nothing to build, but the browser needs a web server to read the data files:

```bash
python -m http.server 8000
```

Then open <http://localhost:8000>.

## Put it online with GitHub Pages

[Settings > Pages](https://github.com/abidhasan17/Natural_Hazards/settings/pages) > Build and deployment > Source: *Deploy from a branch*. Choose the branch and `/ (root)`, then press Save. The first build can take ten minutes. The address will be <https://abidhasan17.github.io/Natural_Hazards/>.

## Rebuild the data

```bash
pip install -r pipeline/requirements.txt
```

```bash
python pipeline/geography.py            # coastlines, lakes, borders, counties, towns, radar sites
```

Hurricanes:

```bash
python pipeline/tracks.py               # tracks: downloads IBTrACS, 330 MB
python pipeline/losses.py               # losses, flood insurance, links to NHC reports
python pipeline/satellite.py            # one infrared picture per storm, about 40 GB read
python pipeline/satellite.py --loops    # loops for the storms in curated/loops.txt, about 60 GB read
python pipeline/aerial.py               # crops from NOAA aerial photos
```

Tornadoes:

```bash
python pipeline/tornado_events.py       # NOAA Storm Events, about 700 MB read
python pipeline/tornado_survey.py       # how surveyors used the Enhanced Fujita scale
python pipeline/tornadoes.py            # joins Storm Events, the Storm Prediction Center list and the surveyed track lines
python pipeline/tornado_losses.py       # outbreak costs and insured losses
python pipeline/tornado_pictures.py     # aerial crops and satellite pairs
python pipeline/canada_tornadoes.py     # Canada, all of it: lists, tracks, damage points, aerial photos, losses
```

The databases. The website takes its tornadoes and wind reports from the same records:

```bash
python science/provenance.py --fetch    # the original files, with date and hash
python science/us_tornado.py            # tornadoes in full precision, and their permanent numbers
python science/validate_us_tornado.py   # tests against what was not used
python science/us_wind.py               # thunderstorm wind reports; before pipeline/winds.py
python science/validate_us_wind.py --airports
```

The other hazards, in this order:

```bash
python pipeline/storm_events.py         # NOAA Storm Events for wind, flood, snow and fire, about 600 MB read
python pipeline/winds.py                # thunderstorm winds
python pipeline/floods.py               # floods in the United States; needs raw/NfipClaimsV3.parquet, which losses.py downloads
python pipeline/world_floods.py         # floods worldwide; after tracks.py, for the cyclones that brought them
python pipeline/winter.py               # snow and ice storms
python pipeline/fires.py                # wildfires
python pipeline/quakes.py               # earthquakes
python pipeline/sea.py                  # depth of the sea, for tsunami travel times
python pipeline/tsunamis.py             # tsunamis, after quakes.py
python pipeline/eruptions.py            # volcanic eruptions
python pipeline/other_losses.py         # costs, federal aid and insured losses, last
```

The graphics, the tables to take along, and the recount, after all lists:

```bash
python pipeline/pictures.py             # the numbers behind the ten graphics
python pipeline/tables.py               # every list as one CSV file in data/csv
python science/tables.py                # the tables of the workbench and their catalog
python checks/recount.py                # downloads the original lists again (700 MB) and compares
```

The research sections:

```bash
python pipeline/research.py             # checks curated/research.csv against Crossref
```

The forecast. `forecast_requirements.txt` holds all it needs:

```bash
python pipeline/forecast.py out --keep  # makes one from the newest runs, about two minutes
python pipeline/forecast_grade.py out   # grades the kept ones whose days are over
```

On GitHub the job `.github/workflows/forecast.yml` does both every six hours, since 2 January 2027, and puts the files on a branch of their own, `forecast`, which always holds a single commit. To stop it: Actions, Forecast, the three dots, Disable workflow.

What the forecast learned from past weather lies in `pipeline/forecast_learned.npz`, and how well that worked in `data/forecast-skill.json`. To learn it again, which reads roughly 100 GB:

```bash
python pipeline/forecast_past.py masks      # the land each map shows
python pipeline/forecast_past.py collect    # 76 past forecasts of ECMWF, and the rain and snow that came
python pipeline/forecast_past.py cold       # days with snow in NOAA's storm model
python pipeline/forecast_past.py learn      # rain and snow
python pipeline/gusts.py collect            # 163 days of NOAA's storm model and of airport winds
python pipeline/gusts.py coarse             # the wind of ECMWF's model on those of them it has
python pipeline/gusts.py radar              # radar pictures of 82 of them
python pipeline/gusts.py learn              # gusts, severe wind and storms
python pipeline/forecast_past.py towns      # the usual chance of rain and snow, for the grading
python pipeline/forecast_near.py            # what is on record around each town
```

The fjord behind the pages needs Python 3.13, because Blender comes as a Python package:

```bash
pip install bpy==5.3.1 numba numpy pillow rasterio scipy
```

```bash
cd pipeline/fjord
python elevation.py                     # height of the land, from the Terrain Tiles on AWS
python surface.py                       # color, forest and snow, from Sentinel-2
python trees.py                         # 13 trees and shrubs, leaf by leaf
python waves.py                         # the wave field for the water
python view.py hurricanes 2560 1440 36 sun,sky,flash,data    # one view, about 11 minutes on 4 cores
python pack.py hurricanes               # turns it into the files the page loads
```

`views.json` holds the nine views: where the camera stands, the sun, the clouds. `python suns.py NAME` shows a view under twenty possible suns in a few seconds, and `CROP=0.1,0.3,0.4,0.6 python view.py NAME 2560 1440 24 both` renders a cut-out. `node pipeline/fjord/stills.cjs` saves the still pictures.

To refresh one of them, delete its files in `raw/` (`stormevents/`, `spc_wind.zip`, `fires_*`, `usgs_quakes_*`, `hazel_*`, `gvp_*`) and run its script again.

To refresh the tracks, delete `raw/ibtracs.ALL.v04r01.csv` and run `tracks.py` again. To refresh the tornadoes, delete `raw/spc_tornadoes.csv` and `raw/dat_lines.json` and run the first four tornado scripts again. Once a year the Storm Prediction Center adds a year to its file name; change it at the top of `tornadoes.py`. For Canada delete `raw/canada/ntp-*.json` and run `canada_tornadoes.py`.

After any change, of code or data:

```bash
python -m pytest -q tests               # about 20 seconds; needs Node.js, and GNU Octave for the MATLAB code
python pipeline/app.py                  # tells installed apps that there is something new
```

It writes the list of files and a version number into `sw.js`, and the sizes into `data/offline.json`. Without it the site still shows the newest state, but an installed app without a network keeps the one before.

| Folder | What it holds |
|---|---|
| `sw.js`, `manifest.webmanifest` | the app: what works without a network, its name and icons |
| `assets/js` | the website; `vortex.js` and `twister.js` are the two wind models on their own |
| `assets/js/fjord` | the fjord and the cloud: `living.js` puts the layers together, `land.js` flies between the views, `cloud.js` is the pointer, `weather.js` rain and lightning |
| `assets/fjord` | the pictures of the fjord, in layers; `small` is half the size, `tall` the upright part for phones |
| `assets/js/radar` | reads and draws NEXRAD Level II files, no library needed |
| `assets/js/lab` | the research workbench: `table.js` reads Parquet, `query.js` selects, `stats.js` and `analyse.js` compute, `figure.js` draws for screen, SVG, PNG and PDF. Twins in Python and MATLAB: `science/workbench.py` and `.m` |
| `assets/js/scene` | the tornado and the house |
| `assets/js/labs` | the simulations. The solvers stand on their own: `chamber.js` (tornado), `inflow.js` and `cyclone.js` (hurricane), `pour.js` (downburst), `shallow.js` (water), `spread.js` (fire), `membrane.js` (ground), `lava.js`, `drift.js` (snow). `world.js`, `whirl3d.js` and `storm3d.js` draw |
| `assets/js/hazards` | one file for each of the other seven hazards: what it shows and its tool |
| `assets/js/sea.js` | tsunami travel times, on its own |
| `data` | what the website reads, written by the pipeline; `data/csv` holds the tables to take along, `data/forecast` one old forecast as an example |
| `datasets` | the databases with their documents, the tables of the workbench, the catalog, the registry of permanent numbers |
| `science` | Python scripts that make and test `datasets` |
| `tests` | automatic tests, which GitHub runs after every change |
| `docs` | audit, roadmap, changelog, questions |
| `checks` | the recount: the lists, downloaded and counted again by a script that shares nothing with the pipeline |
| `pipeline` | Python scripts that make `data`, the pictures and the forecast |
| `pipeline/fjord` | elevation, satellite colors, trees, rock, clouds and light of the fjord |
| `pipeline/curated` | tables typed by hand, each row with its source |

### Add a paper

Add a row to `pipeline/curated/research.csv` with the DOI, the title and what it found, and run `research.py`.

### Add a loss figure

Add the source to `pipeline/curated/refs.csv` (tornadoes: `tornado_refs.csv`, other hazards: `insured_refs.csv`), the figure to `losses.csv` (`tornado_losses.csv`, `insured.csv`), and run `losses.py` (`tornado_losses.py`, `other_losses.py`). The script stops if the storm or the source is not found.

## Sources

| What | From | Terms |
|---|---|---|
| Hurricane tracks, winds, pressures, radii | IBTrACS v04r01, NOAA NCEI, [doi:10.25921/82ty-9e16](https://doi.org/10.25921/82ty-9e16) | public, please cite |
| Tornado tracks and ratings | NOAA Storm Prediction Center, [Severe Weather Database](https://www.spc.noaa.gov/wcm/) | public domain |
| Tornadoes in Canada, 1980 to 2009 | Environment and Climate Change Canada, [Canadian National Tornado Database](https://open.canada.ca/data/en/dataset/f314a39f-009d-430b-97b9-d6e0cae22340) | Open Government Licence - Canada |
| Tornadoes in Canada, 2017 on | [Northern Tornadoes Project](https://ntpopendata-westernu.opendata.arcgis.com/), Western University; damage points and photos read live | **CC BY-NC 4.0: not for commercial use** |
| Survey texts, damage, victims | NOAA NCEI, [Storm Events Database](https://www.ncei.noaa.gov/stormevents/) | public domain |
| Surveyed track lines, damage points, photos | NOAA National Weather Service, [Damage Assessment Toolkit](https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer), points and photos read live | public domain, preliminary data |
| Radar | NEXRAD Level II, [doi:10.7289/V5W9574V](https://doi.org/10.7289/V5W9574V), read live from the archive on AWS | open, please cite |
| Thunderstorm wind reports | NOAA Storm Prediction Center, [Severe Weather Database](https://www.spc.noaa.gov/wcm/) | public domain |
| Floods worldwide | DFO - Flood Observatory, Global Flood Records 0.9.0, [doi:10.5281/zenodo.19288170](https://doi.org/10.5281/zenodo.19288170) | CC0, please cite |
| Snowstorms | NOAA NCEI Regional Snowfall Index, [doi:10.25921/r2cd-th81](https://doi.org/10.25921/r2cd-th81) | public, please cite |
| Wildfires | [National Interagency Fire Center](https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/InterAgencyFirePerimeterHistory_All_Years_View/FeatureServer): fire perimeters, incidents, situation reports | public |
| Earthquakes | USGS ComCat, [doi:10.5066/F7MS3QZH](https://doi.org/10.5066/F7MS3QZH), ShakeMap, PAGER and Did You Feel It read live | public domain |
| Deaths and damage by earthquakes, tsunamis, eruptions | NOAA NCEI, [doi:10.7289/V5TD9V7K](https://doi.org/10.7289/V5TD9V7K), [doi:10.7289/V5PN93H7](https://doi.org/10.7289/V5PN93H7), [doi:10.7289/V5JW8BSH](https://doi.org/10.7289/V5JW8BSH) | public, please cite |
| Eruptions | Smithsonian Global Volcanism Program, Volcanoes of the World, [doi:10.5479/si.GVP.VOTW5-2026.5.4](https://doi.org/10.5479/si.GVP.VOTW5-2026.5.4) | please cite |
| Depth of the sea | NOAA NCEI ETOPO 2022, [doi:10.25921/fd45-gt74](https://doi.org/10.25921/fd45-gt74) | public, please cite |
| Federal disaster aid | OpenFEMA Disaster Declarations Summaries, FEMA Web Disaster Summaries | OpenFEMA terms |
| Infrared pictures | GridSat-B1 CDR, NOAA NCEI, [doi:10.7289/V59P2ZKR](https://doi.org/10.7289/V59P2ZKR) | no constraints |
| True-color and 30 m pictures | NASA GIBS, loaded live | open, acknowledged on the site |
| 10 m satellite pairs | [Sentinel-2 on AWS](https://registry.opendata.aws/sentinel-2-l2a-cogs/) | open; contains modified Copernicus Sentinel data |
| Aerial photos | [NOAA Emergency Response Imagery](https://registry.opendata.aws/noaa-eri/) | public domain |
| Cost and deaths, United States | NOAA NCEI Billion-Dollar Disasters, [doi:10.25921/stkw-7w73](https://doi.org/10.25921/stkw-7w73) | public, ended with 2024 |
| Flood insurance | OpenFEMA NFIP Redacted Claims v3 | OpenFEMA terms |
| Coasts, lakes, borders, provinces, counties | Natural Earth; U.S. Census | public domain |
| Towns | [GeoNames](https://www.geonames.org/) | CC BY 4.0 |
| Forecast, two days | NOAA Global Systems Laboratory, HRRR-Cast, [experimental](https://gsl.noaa.gov/news/new-upgrades-to-hrrr-cast-noaas-experimental-ai-powered-regional-model), paper [doi:10.1175/AIES-D-25-0061.1](https://doi.org/10.1175/AIES-D-25-0061.1) | public domain |
| Forecast, ten days | ECMWF open data, AIFS ENS, paper [doi:10.1038/s44387-026-00073-7](https://doi.org/10.1038/s44387-026-00073-7) | CC BY 4.0, changed here |
| Grading of the forecast | NOAA: radar rain (MRMS), [snowfall analysis](https://www.nohrsc.noaa.gov/snowfall_v2/), [storm reports](https://www.spc.noaa.gov/climo/reports/); airports from the [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/) | public domain |
| Shape of the fjord | [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles); Norway: © Kartverket | CC BY 4.0 |
| Colors, forest and snow of the fjord | [Sentinel-2 on AWS](https://registry.opendata.aws/sentinel-2-l2a-cogs/), 12 July 2021 | contains modified Copernicus Sentinel data 2021 |
| Lettering | Sofia Sans, The Sofia Sans Project Authors | SIL Open Font License 1.1 |

This product uses the Federal Emergency Management Agency's OpenFEMA API, but is not endorsed by FEMA. The Federal Government or FEMA cannot vouch for the data or analyses derived from these data after the data have been retrieved from the Agency's website(s).

The full reference list, with the papers behind the wind models, is on the site's Sources page (`assets/js/refs.js`).

## Know before you use the numbers

**Hurricanes**

- Winds are 1-minute means from the U.S. best track. For 509 storms with little or no U.S. wind, the responsible agency's winds are used instead, and the storm page says so.
- The wind field is a Holland (1980) vortex. It is fitted to the reported wind radii where there are any. In 458 passages at airports since 1997 the measured gusts were 82% of its gusts over open water; with that share it typically misses by 5.9 kt ([test](datasets/station-wind/VALIDATION.md)). Do not use it for design.
- Before satellites, storms that stayed at sea were often missed.
- Tracks of 2026 and 2027 are provisional: estimates made while the storms were active, not the final review.
- Checked against NHC's own Atlantic database (HURDAT2, 1851 to 2025): 1,980 of 1,985 peak winds, 1,282 of 1,284 lowest pressures and 724 of 725 landfall winds are identical. The rest are storms whose identifiers were merged.
- NOAA's billion-dollar file dates Frances (1998) and Lili (2002) to August. Their names in the same file say September and October, which is right, so the script matches on the name.

**Tornadoes**

- A rating is an estimate of the wind from the damage. Over open country it is often too low.
- The two NOAA files are joined tornado by tornado. Every join has a probability; about 1 in 70 of those made by rule is expected to be wrong. That the deaths agree in 99.98% of cases shows that the joins are right, not that the numbers are: the two files are not independent.
- In 1993 to 1995 the list of the Storm Prediction Center is an hour off for 518 tornadoes outside Central time. Storm Events is used for them. See [docs/AUDIT.md](docs/AUDIT.md), F3.
- The [integrated tornado database](datasets/us-tornado/README.md) has all of this in full precision, with flags, scores and every correction.
- For more than 10,800 tornadoes since 2007 the track is the line the surveyors drew. The other tracks are straight lines between the points on record.
- Storm Events holds wrong positions for several hundred tornadoes of 2001 and 2003 to 2006, and misses many of 1993 to 1995. The Storm Prediction Center list is used for those.
- The wind on tornado pages is a round model vortex made to fit the rating, the forward speed and the path width. The core radius, the fading of the forward speed outside the core and the place of the center are assumptions. Tested on 9,933 surveyed damage points of 168 random tornadoes since 2014 (EF1 or stronger, 3 miles or longer), it is 2 mph too high in the middle, misses a point by 21 mph on average, and has 58% of them within 20 mph. Within one tornado it hardly tells which points were hit harder (correlation 0.17). Do not use it for design.
- In Canada the same model runs too high: 23 km/h (14 mph) in the middle against 3,317 surveyed points of 125 tornadoes, with a mean miss of 36 km/h and 49% of the points within 32 km/h. It was fitted to American surveys and is used in Canada unchanged.
- Which tornado a damage point belongs to is decided here: the nearest path of that day.
- Canada's tornadoes since 2017 (`data/canada-tornadoes.json` and `data/canada-tornado/2017.json` and later) come from the Northern Tornadoes Project and stay under its license, CC BY-NC 4.0. Give it credit, and do not use them commercially without asking ntp@uwo.ca.
- Canada has no open list for 2010 to 2016. Do not compare the years before with those after: the project looks for fallen trees in satellite pictures, and Ontario and Quebec have four and eight times as many tornadoes of EF1 or stronger since.
- `canada_tornadoes.py` corrects 80 times and two path lengths of the government's list, and the page of each tornado says what was changed. Tested against the government's fact sheet: tornadoes by rating, deaths, injuries, damage, path length, busiest day and month all agree.
- The radar reader was compared with Py-ART on nine files from 1991 to 2026: every gate is identical, and more than 99.9% of velocities are unfolded the same way.
- 27.4% of the tornadoes of 1950 to 2005 came at night, with 39.8% of the deaths. Ashley and others (2008) found 27.3% and 39.3%.

**The simulations**

- They show which way things go. They are too simple to design with, and the land in them is made up.
- The hurricane has no gusts and turns the air inward a little too much: 24° to 32° over the sea, where Zhang and Uhlhorn (2012) measured 22.6° on average.
- Run-up of a tsunami is within 14% of Synolakis' law on a plane beach. A fire at an angle to the grid is up to 13% slow. Lava spreads too slowly in the first minutes.
- The final shape of a snowdrift behind a fence is the one Tabler (1980) measured, not a result.

**The forecast**

- It is an experiment. Warnings, and every decision, belong to the National Weather Service.
- Tried on weeks it had not seen: rain of a tenth of an inch or more is forecast 55% better than the usual chance of the season on day 1, 35% on day 5 and 7% on day 10. Of the days with "30%" rain it came on 32 in 100 in the first three days.
- The strongest gust of the day is off by 4.5 mph on average in the first two days and by 7 to 8 mph after that, at 2,714 airports.
- Severe wind and storms were learned and tested on NOAA's classic storm model, whose fields the AI model copies. The AI model itself keeps only 40 hours of its past, so how good it is shows only in the daily grades.
- Flash floods, hail, tornadoes, ice, surge and hurricane winds are not in it. In Alaska, Hawaii and Puerto Rico the corrections are untested.

**The other hazards**

- Thunderstorm winds, winter storms and wildfires cover the United States only. No open worldwide lists of the same kind were found that may be passed on.
- Deaths and people displaced in the worldwide floods are those of the news at the time. Later counts can be far from them. Clear slips are corrected in `pipeline/curated/world_flood_fixes.csv`, each with its reason.
- The outlines of the last 381 flood reports sat three reports too far along on the observatory's site in December 2026. `world_floods.py` puts them back by comparing the area of each outline with the area on file, and stops doing so once the site is right.
- Most thunderstorm wind speeds are estimates. The rise of the totals is better reporting.
- 112 wind gusts that were typed in as knots although the report says miles per hour are corrected.
- Damage in Storm Events is a quick estimate, often blank and often far below the final cost. Where NOAA later published a total cost, the event page shows that instead.
- Storm Events gives wildfires no position. Its reports are joined to a fire by the first fire named in the text, in the same state and year, if the county or the weather office fits too. What these rules get wrong is put right by hand in `fire_links.csv` and `fire_fixes.csv`, each with its reason. Every run of `fires.py` writes the joins without a full name to `raw/fires_weak.json`; look through them after an update.
- NOAA has a report on only 2,338 of the 13,774 wildfires since 1996. The pages of the others say that nothing is on file. The deaths of 31 fires come from official lists, in `fire_deaths.csv`.
- Some weather offices file the cost of fighting a fire as its damage. Those pages say "Damage or cost".
- About half of the wildfires have no date beyond the year. For 3,622 more only the day of the first national report is known, which can be weeks late.
- Days of American floods, ice storms and wildfires are those of the place, not UTC.
- Earthquakes of magnitude 6 are far from complete before about 1950.
- Tsunami travel times come from the depth of the sea alone. Against 1,824 arrivals measured more than three hours away in 81 tsunamis, half are within 4 percent and four in five within 10.
- The downburst (Vicroy 1991), the fire (Cruz and Alexander 2019), the swaying buildings, the iced line and the falling ash are simple models to learn from. Do not use them for design.
