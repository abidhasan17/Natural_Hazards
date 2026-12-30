# Natural Hazards Record

An open record of natural hazards for the wind engineering community. Pick a hazard, a year and a storm, and see its track, satellite pictures, wind field, losses and insurance, with the source of every number.

The hurricane section is open. Tornadoes, thunderstorm winds, floods, wildfires and the rest are listed on the front page and will follow.

## What is in the hurricane section

- **Every season since 1842.** 13,307 tropical cyclones from all basins, on one chart you pick a year from.
- **Season page.** All tracks on a map, a player, and a list you can sort by wind, pressure, landfall, ACE or damage.
- **Storm page.** Track with a moving wind field, contours of the highest wind, and an anemometer you can place anywhere: wind speed and direction through the storm, as 1-min, 10-min or 3-s gust, saved as CSV.
- **Pictures.** Infrared for almost every storm since 1980, NASA true color since 2000, NOAA aerial photos of the damage since 2005.
- **Losses and insurance.** Total cost, flood insurance claims, and single figures from official reports outside the United States.
- **Check a site.** Every storm that passed within a distance you choose, how strong it was, and how often that happens.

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
python pipeline/geography.py            # coastlines and borders
python pipeline/tracks.py               # tracks: downloads IBTrACS, 330 MB
python pipeline/losses.py               # losses, flood insurance, links to NHC reports
python pipeline/satellite.py            # one infrared picture per storm, about 40 GB read
python pipeline/satellite.py --loops    # loops for the storms in curated/loops.txt, about 60 GB read
python pipeline/aerial.py               # crops from NOAA aerial photos
```

IBTrACS is updated three times a week. To refresh the tracks, delete `raw/ibtracs.ALL.v04r01.csv` and run `tracks.py` again.

| Folder | What it holds |
|---|---|
| `assets/js` | the website; `vortex.js` is the wind model on its own |
| `data` | what the website reads, written by the pipeline |
| `pipeline` | Python scripts that make `data` and the pictures |
| `pipeline/curated` | tables typed by hand, each row with its source |

### Add a loss figure

Add the source to `pipeline/curated/refs.csv`, add the figure to `pipeline/curated/losses.csv`, and run `losses.py`. The script stops if the storm or the source is not found.

## Sources

| What | From | Terms |
|---|---|---|
| Tracks, winds, pressures, radii | IBTrACS v04r01, NOAA NCEI, [doi:10.25921/82ty-9e16](https://doi.org/10.25921/82ty-9e16) | public, please cite |
| Infrared pictures | GridSat-B1 CDR, NOAA NCEI, [doi:10.7289/V59P2ZKR](https://doi.org/10.7289/V59P2ZKR) | no constraints |
| True-color pictures | NASA GIBS, loaded live | open, acknowledged on the site |
| Aerial photos | [NOAA Emergency Response Imagery](https://registry.opendata.aws/noaa-eri/) | public domain |
| Cost and deaths, United States | NOAA NCEI Billion-Dollar Disasters, [doi:10.25921/stkw-7w73](https://doi.org/10.25921/stkw-7w73) | public, ended with 2024 |
| Flood insurance | OpenFEMA NFIP Redacted Claims v3 | OpenFEMA terms |
| Coasts and borders | Natural Earth; U.S. Census | public domain |

This product uses the Federal Emergency Management Agency's OpenFEMA API, but is not endorsed by FEMA. The Federal Government or FEMA cannot vouch for the data or analyses derived from these data after the data have been retrieved from the Agency's website(s).

The full reference list, with the papers behind the wind model, is on the site's Sources page (`assets/js/refs.js`).

## Know before you use the numbers

- Winds are 1-minute means from the U.S. best track. For 509 storms with little or no U.S. wind, the responsible agency's winds are used instead, and the storm page says so.
- The wind field is a Holland (1980) vortex. It is fitted to the reported wind radii where there are any. At six stations in Hurricane Delta (2020) its gusts missed the reported ones by 13 kt on average. Do not use it for design.
- Before satellites, storms that stayed at sea were often missed.
- Tracks of 2026 and 2027 are provisional: estimates made while the storms were active, not the final review.
- Checked against NHC's own Atlantic database (HURDAT2, 1851 to 2025): 1,980 of 1,985 peak winds, 1,282 of 1,284 lowest pressures and 724 of 725 landfall winds are identical. The rest are storms whose identifiers were merged.
- NOAA's billion-dollar file dates Frances (1998) and Lili (2002) to August. Their names in the same file say September and October, which is right, so the script matches on the name.
