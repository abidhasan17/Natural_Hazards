# Audit of the repository

2 January 2027, at commit `642a1d4`. Every number here was counted from the files in `raw/` and `data/`, not estimated. Findings have numbers so that the changelog and the roadmap can point to them.

## What exists and works

| Part | State |
|---|---|
| Hazards | Nine, in eleven lists: 162,209 events |
| Website | Static, no build step, GitHub Pages, installable, works without a network |
| Pipelines | 45 Python scripts that rebuild `data/` from the original files |
| Independent check | `checks/recount.py` downloads 16 lists again and compares them: 142,309 of 142,365 entries agree |
| Corrections | In tables under `pipeline/curated/`, most with a reason. Some are made in code and not listed (F7) |
| Models | Holland (1980) for hurricanes, three published vortex profiles for tornadoes, one simulation for each hazard. Each page names its equations and limits |
| References | 216 with a DOI, every title compared with Crossref |

## Findings in the data

### F1. Unknown and zero are the same

`record.py` stores only values that are neither zero nor missing, so "no damage" and "nobody knows" cannot be told apart. The sources can tell them apart, at least in part:

- SPC tornado list: 29,852 of 73,458 lines have a loss of 0. NOAA's format description says "Entry of 0 does not mean $0". 473 widths and 123 lengths are 0 and mean "not recorded".
- SPC wind list: 112,952 of 562,088 lines have a speed of 0. These are reports of damage without a speed.
- Storm Events, tornado rows: property damage is blank in 10,922 rows and a stated zero in 21,989.

Deaths and injuries are different: a 0 is what the office reported, but before 1996 it can also mean that nothing was written down.

### F2. The linkage forgets how sure it is

`tornado_link.py` joins 81,788 county rows of Storm Events with 73,458 lines of the SPC list. It computes a cost for every join and then throws it away. Second-best candidates and rows without a partner are not kept either.

With the scores kept (the joins stay the same), for 1950 to 2025:

| How a row was joined | Rows |
|---|---|
| Same minute, place, length and rating | 55,919 |
| Chain of county pieces, lowest cost | 23,468 |
| Loose piece, added by position | 686 |
| No partner | 321 |

895 chains have a cost above 8, 1,057 have a second choice within 2 points. See F3 for why most of these are still right.

### F3. The SPC list is an hour off in 1993 to 1995, outside Central time

Among tornadoes joined with Storm Events, the two begin times agree within two minutes in 99.7 to 100% of cases for 1950 to 1992 and in 98 to 100% since 1996. In 1993 to 1995:

| Zone in Storm Events | Tornadoes | Agree | Storm Events exactly 60 min later | Exactly 60 min earlier |
|---|---|---|---|---|
| CST | 1,667 | 95.7% | 0.1% | 0.2% |
| EST | 617 | 35.2% | 59.2% | 0.8% |
| MST | 214 | 34.1% | 0.9% | 57.5% |

That is what one gets when the conversion to Central time is made twice. Length, width, rating and casualties of these pairs are the same.

Which list is right? The texts of Storm Events sometimes name the clock time with its zone. For 31 of these tornadoes they do: 25 are within 15 minutes of the Storm Events time, none is within 15 minutes of the SPC time. One example is the F4 in Petersburg, Virginia, on 6 August 1993: the text says 1330 EDT, Storm Events 12:30 EST, which is the same, and the SPC list 10:30 CST, which is an hour earlier.

The website took the SPC time whenever the two differed by more than 15 minutes. So more than 500 tornadoes of these three years were an hour off on it. (Corrected on 2 January 2027; together with F4 it moved 546 begin times and nothing else.) We have not found this error described elsewhere, but our search was short.

### F4. Time zone code 6 was read wrongly, by us

The SPC list has 28 tornadoes with time zone code 6, which its format description does not explain. `tornadoes.py` read it as Mountain Standard Time. All 28 fall between April and September, and Storm Events has "MDT" for every one that it can be joined with. So it is Mountain Daylight Time, and the website shows these 28 tornadoes one hour late. Eight more have code 0, which means unknown; Central Standard Time is assumed for them without saying so.

### F5. Identifiers can change

A tornado gets its id from the first Storm Events row it was joined with, or, for 1,014 tornadoes without one, from its place in the SPC list of that year (101 of them since 2007). If NOAA adds a row, or a join changes, the id changes, and links and citations break.

### F6. Different kinds of numbers look alike

- Tornado winds are estimates from damage, taken from the survey text or from the survey line. The file does not say which.
- Wind reports before 2006 do not say whether a speed was measured. 114,542 have a speed of unknown kind. Since 2006 there are 42 measured sustained winds (`MS`) that the site counts as measured gusts.
- Track geometry has four origins (surveyed line, points of the two lists, county crossings, straight line). Only the first is marked.
- Path width was the mean width until 1994 and the greatest width since 1995 (Agee and Childs 2014, [doi:10.1175/JAMC-D-13-0235.1](https://doi.org/10.1175/JAMC-D-13-0235.1)). The site says so in a note, the data do not.

### F7. Corrections without a record

These are made in code. Each has a reason in a comment, but there is no list with the old value, the new value and the record:

- 112 wind gusts typed in as knots although the text says miles per hour
- one gust measured inside the El Reno tornado of 2011, removed
- positions outside the country (5 begin, 2 end points) set to unknown
- end times before the begin, or more than six hours after it, set to the begin (13 rows)
- 73 pairs of SPC lines joined at a county line; by our own count about one in ten of these joins is wrong
- ratings raised to the highest along the path where the SPC list has only that of the first county

### F8. Precision is lost on the way to the page

Positions are rounded to 0.001 degree (about 100 m), lengths to 0.1 mile, damage to 1,000 dollars. For drawing that is enough. But `data/csv/tornadoes-us.csv` is made from the same rounded file, so 918 tornadoes with a path of less than 0.05 mile have a length of 0.0 there.

### F9. Double entries

The SPC tornado list has 6 pairs of lines that are the same in everything but the number, the wind list 670. They may be real double entries or two reports of one event. Nothing marks them.

### F10. Agreement is not accuracy

The website says that deaths agree in 99.98% of cases between the two lists. They are not independent: the older part of Storm Events was filled from the SPC list, and since 1996 both come from the same offices. Agreement shows that the join is right, not that the number is.

### F11. The wind list of 2004 has local time as if it were Central time

Found on 2 January 2027 while pairing the wind list with Storm Events. In 2004, 5,248 reports outside Central time are off by exactly the difference between the zones: an hour late in the East, an hour early in the Mountain zone, two hours early on the Pacific coast. In Central time nothing is off, and in other years hardly anything.

Which list is right was settled with a witness that neither of them wrote. Airports put the strongest gust and its minute, in UTC, into their own coded reports (METAR, remark PK WND). Of 37 measured gusts of 2004 with such a remark of the same strength, 33 agree with Storm Events within 10 minutes, and **none** with the list. The pairs are in `datasets/us-thunderstorm-wind/review/airports.csv`.

*Done:* Storm Events is used. For the 104 reports that only the list has, the hour is inferred and flagged (T2). The website showed the wrong hours until this date.

### F12. Storm Events calls all wind reports of 1992 Pacific time

6,443 rows of 1992 say PST, also those of Texas and Ohio. Read as Central Standard Time, like the years before, they agree with the other list to the minute.

*Done:* read as Central Standard Time. The website never used these times.

### F13. Miles per hour typed in as knots

640 speeds have the same number as their text, but the text says miles per hour: 60 mph are 52 knots. The website had corrected 112 of them, only measured ones since 2006.

*Done:* corrected where the text has the number in miles per hour, none that fits it in knots, and it is 58 or more. In a sample of 463 airport gusts, 6 more look like this (1.3%), without a text that shows it. So some remain.

### F14. Gusts at airports rise because the instruments changed

Mean yearly maximum of 179 airports with at least 27 complete years of 1997 to 2024: as reported it rises by 2.5 knots in ten years (95%: 1.8 to 3.2), the strongest two-minute wind by 0.2 (-0.2 to 0.5). The ratio of gust to two-minute wind on windy days jumps twice: 2005 to 2009 (+5.6% in the median) and from 2017 on (+8.2%). DeGaetano, Spaccio and Fernández-Cabán (2026, 10.1175/JAMC-D-25-0168.1) found the same two changes in one-minute data with another method, 5% to 7% each: cups to sonic sensors, and another model of sonic sensor from 2018 on. Anybody who reads a trend out of measured gusts of these years reads the instruments. *Done: gusts adjusted in `datasets/station-wind`, reported values kept beside them. The measured gusts in the lists of thunderstorm wind reports come from many networks and are not adjusted.*

### F15. The strongest gusts in NOAA's archives are broken sensors

Of 991 daily gusts over 100 knots at 469 airports, 99.9% have nothing outside the instrument that speaks for them: no neighbor, no report, no windy day, no cyclone. Both archives, the daily one and the coded reports, repeat them, so comparing the two does not help. *Done: a rule that asks for a witness from 40 knots on; the gusts stay in the files with a flag.*

## Findings in the method

### M1. No automatic tests

There is a recount of the results, but no test for the parts: time zones, units, joins, the wind models. A change can break one without anybody noticing.

### M2. No record of the sources used

`common.download()` keeps a file but not where and when it came from, nor a hash. Storm Events replaces its files several times a year: the directory has two or three versions of some years.

### M3. Rates without uncertainty

"Check a site" says "once in 12 years" from a count and a number of years, without an interval. With a handful of events the true rate can easily be half or double.

*Done:* from ten events on a 95% interval stands beside the rate, from whole years drawn again. With fewer the page gives the bare count.

### M4. Statistics are fixed

Charts can be filtered by state or basin on some pages. There is no way to ask an own question, to compare two regions, or to take a figure along in a form that a paper needs (SVG, PDF) together with the query behind it.

### M5. No observations of wind

For a wind engineering platform the largest gap: the site has reports and best tracks, but no series of measured wind. Extreme value analysis of storm reports would be wrong, because their number and quality change with people, phones and rules. It needs stations with a known exposure, averaging time and history.

## What we decided not to call a problem

- The joins themselves. Tested with four kinds of information that the linkage does not use (see `datasets/us-tornado/VALIDATION.md`), they hold.
- The file format of the website. It is small and fast and stays as it is. Full precision goes into separate files.
