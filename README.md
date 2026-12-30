# Natural Hazards Record

An open record of natural hazards for the wind engineering community. Pick a hazard, a year and a storm, and see its track, wind field, satellite, radar and aerial pictures, losses and insurance, with the source of every number.

Two hazards are open: **hurricanes** worldwide since 1842 and **tornadoes** in the United States since 1950. Thunderstorm winds, floods, wildfires and the rest are listed on the front page and will follow.

## Hurricanes

- **Every season since 1842.** 13,307 tropical cyclones from all basins, on one chart you pick a year from.
- **Season page.** All tracks on a map, a player, and a list you can sort by wind, pressure, landfall, ACE or damage.
- **Storm page.** Track with a moving wind field, contours of the highest wind, and an anemometer you can place anywhere: wind speed and direction through the storm, as 1-min, 10-min or 3-s gust, saved as CSV.
- **Pictures.** Infrared for almost every storm since 1980, NASA true color since 2000, NOAA aerial photos of the damage since 2005.
- **Losses and insurance.** Total cost, flood insurance claims, and single figures from official reports outside the United States.

## Tornadoes

- **Every tornado since 1950.** More than 74,000, by year, state and rating, and the season moving across the country month by month.
- **Day page.** An outbreak played on a map, with what the weather offices wrote.
- **Tornado page.** The track (for most recent tornadoes the line the surveyors drew), a model wind field that travels with it, and the gust, direction and pressure at any spot, with three vortex models you can adjust. Survey text, victims by place, losses.
- **Damage points.** Every building and tree the National Weather Service surveyed, with its degree of damage, wind and photo, beside the gust the model has at the same place. Saved as CSV.
- **Radar.** For tornadoes since 1991 the page reads the original NEXRAD files from NOAA's archive in your browser: velocity, reflectivity and debris, scan by scan, with the rotation measured at the tornado.
- **Pictures.** Aerial photos and satellite pairs of the damage path, and every clear Landsat and Sentinel-2 pass since 2013.
- **A tornado passes a house.** The wind model drawn from the ground at true scale. Parts of the house fail at the winds of the Enhanced Fujita scale, listed beside the winds surveyors gave for 37,867 real houses.

**Check a site** lists every hurricane or tornado that came near a place, and how often that happens.

## Look at it on your computer

The site is plain HTML, CSS and JavaScript. There is nothing to build, but the browser needs a web server to read the data files:

```bash
python -m http.server 8000
```

Then open <http://localhost:8000>.

## Put it online with GitHub Pages

Settings > Pages > Build and deployment > Source: *Deploy from a branch*. Choose the branch and `/ (root)`, then Save. The address will be <https://abidhasan17.github.io/Natural_Hazards/>.

## Rebuild the data

```bash
pip install -r pipeline/requirements.txt
```

```bash
python pipeline/geography.py            # coastlines, borders, counties, towns, radar sites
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
```

To refresh the tracks, delete `raw/ibtracs.ALL.v04r01.csv` and run `tracks.py` again. To refresh the tornadoes, delete `raw/spc_tornadoes.csv` and `raw/dat_lines.json` and run the first four tornado scripts again. Once a year the Storm Prediction Center adds a year to its file name; change it at the top of `tornadoes.py`.

| Folder | What it holds |
|---|---|
| `assets/js` | the website; `vortex.js` and `twister.js` are the two wind models on their own |
| `assets/js/radar` | reads and draws NEXRAD Level II files, no library needed |
| `assets/js/scene` | the tornado and the house |
| `data` | what the website reads, written by the pipeline |
| `pipeline` | Python scripts that make `data` and the pictures |
| `pipeline/curated` | tables typed by hand, each row with its source |

### Add a loss figure

Add the source to `pipeline/curated/refs.csv` (tornadoes: `tornado_refs.csv`), the figure to `losses.csv` (`tornado_losses.csv`), and run `losses.py` (`tornado_losses.py`). The script stops if the storm or the source is not found.

## Sources

| What | From | Terms |
|---|---|---|
| Hurricane tracks, winds, pressures, radii | IBTrACS v04r01, NOAA NCEI, [doi:10.25921/82ty-9e16](https://doi.org/10.25921/82ty-9e16) | public, please cite |
| Tornado tracks and ratings | NOAA Storm Prediction Center, [Severe Weather Database](https://www.spc.noaa.gov/wcm/) | public domain |
| Survey texts, damage, victims | NOAA NCEI, [Storm Events Database](https://www.ncei.noaa.gov/products/storm-events-database) | public domain |
| Surveyed track lines, damage points, photos | NOAA National Weather Service, [Damage Assessment Toolkit](https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer), points and photos read live | public domain, preliminary data |
| Radar | NEXRAD Level II, [doi:10.7289/V5W9574V](https://doi.org/10.7289/V5W9574V), read live from the archive on AWS | open, please cite |
| Infrared pictures | GridSat-B1 CDR, NOAA NCEI, [doi:10.7289/V59P2ZKR](https://doi.org/10.7289/V59P2ZKR) | no constraints |
| True-color and 30 m pictures | NASA GIBS, loaded live | open, acknowledged on the site |
| 10 m satellite pairs | [Sentinel-2 on AWS](https://registry.opendata.aws/sentinel-2-l2a-cogs/) | open; contains modified Copernicus Sentinel data |
| Aerial photos | [NOAA Emergency Response Imagery](https://registry.opendata.aws/noaa-eri/) | public domain |
| Cost and deaths, United States | NOAA NCEI Billion-Dollar Disasters, [doi:10.25921/stkw-7w73](https://doi.org/10.25921/stkw-7w73) | public, ended with 2024 |
| Flood insurance | OpenFEMA NFIP Redacted Claims v3 | OpenFEMA terms |
| Coasts, borders, counties | Natural Earth; U.S. Census | public domain |
| Towns | [GeoNames](https://www.geonames.org/) | CC BY 4.0 |

This product uses the Federal Emergency Management Agency's OpenFEMA API, but is not endorsed by FEMA. The Federal Government or FEMA cannot vouch for the data or analyses derived from these data after the data have been retrieved from the Agency's website(s).

The full reference list, with the papers behind the wind models, is on the site's Sources page (`assets/js/refs.js`).

## Know before you use the numbers

**Hurricanes**

- Winds are 1-minute means from the U.S. best track. For 509 storms with little or no U.S. wind, the responsible agency's winds are used instead, and the storm page says so.
- The wind field is a Holland (1980) vortex. It is fitted to the reported wind radii where there are any. At six stations in Hurricane Delta (2020) its gusts missed the reported ones by 13 kt on average. Do not use it for design.
- Before satellites, storms that stayed at sea were often missed.
- Tracks of 2026 and 2027 are provisional: estimates made while the storms were active, not the final review.
- Checked against NHC's own Atlantic database (HURDAT2, 1851 to 2025): 1,980 of 1,985 peak winds, 1,282 of 1,284 lowest pressures and 724 of 725 landfall winds are identical. The rest are storms whose identifiers were merged.
- NOAA's billion-dollar file dates Frances (1998) and Lili (2002) to August. Their names in the same file say September and October, which is right, so the script matches on the name.

**Tornadoes**

- A rating is an estimate of the wind from the damage. Over open country it is often too low.
- The two NOAA files are joined tornado by tornado. Where both have a tornado, the deaths agree in 99.98% of cases and the ratings in 99.9%.
- For more than 10,800 tornadoes since 2007 the track is the line the surveyors drew. The other tracks are straight lines between the points on record.
- Storm Events holds wrong positions for several hundred tornadoes of 2001 and 2003 to 2006, and misses many of 1993 to 1995. The Storm Prediction Center list is used for those.
- The wind on tornado pages is a round model vortex made to fit the rating, the forward speed and the path width. The core radius, the fading of the forward speed outside the core and the place of the center are assumptions. Tested on 9,933 surveyed damage points of 168 random tornadoes since 2014 (EF1 or stronger, 3 miles or longer), it is 2 mph too high in the middle, misses a point by 21 mph on average, and has 58% of them within 20 mph. Within one tornado it hardly tells which points were hit harder (correlation 0.17). Do not use it for design.
- Which tornado a damage point belongs to is decided here: the nearest path of that day.
- The radar reader was compared with Py-ART on nine files from 1991 to 2026: every gate is identical, and more than 99.9% of velocities are unfolded the same way.
- 27.4% of the tornadoes of 1950 to 2005 came at night, with 39.8% of the deaths. Ashley and others (2008) found 27.3% and 39.3%.
