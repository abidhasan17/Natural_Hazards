# Method

How the database is made from the original files, step by step. The code is `science/us_wind.py`; the tests are in `science/validate_us_wind.py`.

## 1. Sources

| Source | What it gives | Rows |
|---|---|---|
| SPC list, Storm Prediction Center, wind 1955 to 2025 | time, position, speed, type since 2006, deaths, injuries, loss | 562,088 |
| Storm Events, NCEI, event type Thunderstorm Wind, 1955 to 2026 | the same, and who reported it, text, damage in dollars | 586,724 |
| Database us-tornado, this site | tornadoes that were near a report | |
| IBTrACS v04r01, NCEI | tropical cyclones that were near a report | |
| County outlines, U.S. Census Bureau | whether a position lies in its county | |

`SOURCES.json` has the address, the time of retrieval, the size and the SHA-256 of every file. Other event types, such as High Wind and Marine Thunderstorm Wind, are not in the database.

## 2. Time

- The SPC list is in Central Standard Time. Storm Events is in the zone that the row names.
- **1992:** all rows of Storm Events say PST, also those of Texas and Ohio. The clock is that of the years before, Central Standard Time. 6,443 reports are corrected (flag T1).
- **2004:** outside Central time the SPC list has the local standard time as if it were Central. Coded reports of airports decide it: of 37 gusts, 33 agree with Storm Events within ten minutes and none with the list. Storm Events is used (flag T1). For 104 reports that only the list has, the zone of their county is taken (flag T2).
- If the lists differ by an hour or more and nobody knows why, the time of Storm Events is used (733 reports, flag T3).

## 3. Pairing the two lists

Steps go from strict to loose. Each takes what the one before left over, and uses every row once.

| Step | The two rows agree in |
|---|---|
| same entry | minute, position (0.01°), speed |
| same time, county and speed | that, where Storm Events has no position; later also where it has one |
| whole hours apart | position and speed, or county and speed, with one or two hours between them |
| same time and place | that, with another speed |
| same time and county | that, with another speed |
| same time, state and speed | that, if there is exactly one such row on either side |
| near in time and place | the nearest one within 10 minutes and 10 km |

Equal rows are paired in the order of the files. How many pairs can be false is tested by moving one list three days ([VALIDATION.md](VALIDATION.md)).

## 4. Place

The position of Storm Events. The one of the SPC list is used where Storm Events has none, or where its position lies more than 5 km outside the county and that of the list is nearer. Positions outside the country are removed and listed. `county_gap_km` is the distance to the county outline.

## 5. Speed

- The speed of Storm Events, or of the SPC list where it has none. Zero means that no speed was given.
- `speed_kind` comes from the type in Storm Events, or in the SPC list: measured or estimated, gust or sustained. Before 1996 nobody says, until 2005 often not.
- **Typed in miles per hour:** the field is in knots, but sometimes holds the number that the text gives in miles per hour. It is corrected if the text has exactly this number in miles per hour, none that would fit the field in knots, and the field is 58 or more. From there on the gust is severe either way. Below it, 50 or 52 can be a default that has nothing to do with the text. 640 reports (flag V5).
- **Digits missing:** in 1993 to 1995 a few rows of Storm Events have a 7 where the list has 87. The list is used for 59 reports.

## 6. Corrections

`corrections` has every record that is not as in its source, with the old and the new value.

| Rule | Records | What |
|---|---|---|
| `zone-1992` | 6,443 | PST in Storm Events read as Central Standard Time |
| `zone-2004` | 5,352 | time in the SPC list outside Central time |
| `mph-as-knots` | 640 | speed typed in miles per hour |
| `speed-1995` | 59 | digit missing in Storm Events |
| `no-place` | 39 | position outside the country |

## 7. Losses

Deaths and injuries: the larger number of the two lists; both are kept (flag H1 where they differ). Damage since 1996: Storm Events in dollars of the year, the SPC list where its field is empty. Until 1995 only the class of the SPC list is known, given as two limits. An empty field is unknown, a stated zero is a zero.

## 8. What else was near

- **Tornado:** the nearest one of the database us-tornado whose path, taken as a straight line, passes within 10 km while it was on the ground, give or take 15 minutes. Flag N1 within 5 km. Such a gust can come from the tornado, the rear-flank downdraft or the gust front.
- **Tropical cyclone:** the nearest center within 500 km at that time, between the positions of the best track (flag N2).
- **Repeats:** same minute, place and speed as a report before it (flag R1).

## 9. What changed in the record itself

- Reports grew with telephones, spotters and the wish to verify warnings (Doswell and others 2005, [doi:10.1175/WAF866.1](https://doi.org/10.1175/WAF866.1)).
- Storm Events has no positions for 1993 to 1995, and some reports of these years are missing.
- In 2006 the lists began to say which gusts were measured (Edwards and others 2018, [doi:10.1175/JAMC-D-17-0306.1](https://doi.org/10.1175/JAMC-D-17-0306.1)).
- Measured gusts grew from about 1,000 a year in 2006 to 4,700 in 2025, mostly because more networks are read.
- A few reports can stand for a severe event, and many for a milder one (Trapp and others 2006, [doi:10.1175/WAF925.1](https://doi.org/10.1175/WAF925.1)).

A trend in these reports is not a trend in wind.
