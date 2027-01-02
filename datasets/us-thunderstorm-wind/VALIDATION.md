# Validation

Made by `science/validate_us_wind.py`, version 0.9.0. Every number can be made again with that script.

## The books balance

Each of the 562,088 lines of the SPC list and each of the 586,724 thunderstorm wind rows of Storm Events is used exactly once, and nothing is left over: 594,070 reports.

## Are the pairs right?

Both lists hold mostly the same reports, so they were paired step by step, from strict to loose. Two tests: the same pairing with the SPC list moved by three days can find only false pairs, which tells how many false ones to expect. And deaths and injuries were not used for the pairing, so they can be compared.

| Step | Pairs | False ones expected | With casualties in the list | Same casualties in both |
|---|---|---|---|---|
| same entry | 521,650 | 5.0 | 4,789 | 99.6% |
| same time, county and speed | 25,503 | 4.7 | 362 | 93.4% |
| whole hours apart | 5,981 | 4.6 | 59 | 93.2% |
| same time and place | 297 | 0.0 | 1 | 100.0% |
| same time and county | 509 | 0.8 | 11 | 90.9% |
| same time, state and speed | 777 | 16.1 | 8 | 100.0% |
| near in time and place | 25 | 1.7 | 1 | 0.0% |

7,346 lines are only in the SPC list and 9,563 rows until 2025 only in Storm Events, nearly all of 1993 to 2005.

## Is the clock right?

In 2004 the two lists are an hour or two apart outside Central time. Airports know better: their coded reports have the strongest gust with its minute, in UTC. Of 37 gusts of the same strength, **33 agree with Storm Events within 10 minutes and none with the SPC list**. The single pairs are in `review/airports.csv`.

## Are measured gusts right?

From all gusts reported by automated airport stations, 300 station-years were drawn by chance. For 463 gusts the airport's coded report has a peak wind:

- 441 (95.2%) have the same speed, give or take 2 knots
- 434 (93.7%) have the same time, give or take 10 minutes
- 6 look like miles per hour typed in as knots, without a text that would show it. So about 1 in 77 measured gusts is probably 15% too high.

This tests whether numbers were copied correctly. It does not test the instruments, their height or what stands around them. Mesonets, which bring most measured gusts, could not be tested this way.

## Measured and estimated speeds are two different things

Reports of 50 knots and more since 2006:

| | Measured | Estimated |
|---|---|---|
| Reports | 49,021 | 295,724 |
| Exactly 50 or 52 knots | 25.0% | 66.0% |
| Miles per hour that end in 0 or 5 | 17.7% | 36.0% |
| Median | 62 mph | 60 mph |
| Reach 75 mph | 9.3% | 6.8% |

By chance 20% would end in 0 or 5. Edwards and others (2018) found the same spikes, and that people overestimate wind. **Use measured gusts for anything about wind speeds.**

## Are the places right?

Is the position inside the county that the report names?

| Years | Reports | Inside | Inside or within 2 km | More than 50 km away |
|---|---|---|---|---|
| 1955 to 1992 | 89,912 | 94.9% | 98.0% | 308 |
| 1993 to 1995 | 24,839 | 94.5% | 96.9% | 350 |
| 1996 to 2006 | 129,836 | 95.9% | 98.5% | 370 |
| 2007 to 2026 | 343,378 | 98.2% | 99.7% | 231 |

## What these tests cannot show

- Whether a report belongs to the strongest wind of a storm. Most wind is not reported by anybody.
- Whether an estimated speed is right.
- The exposure, height and averaging time of the instruments. The sources do not say.
