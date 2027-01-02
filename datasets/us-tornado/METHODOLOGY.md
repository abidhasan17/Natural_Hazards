# Method

How the database is made from the original files, step by step. The code is `pipeline/tornado_link.py` (joining), `pipeline/tornadoes.py` (shared with the website), `pipeline/tornado_survey.py` (surveyed lines), `science/linkage.py` (probabilities) and `science/us_tornado.py` (tables).

## 1. Sources

| Source | What it gives | One row is |
|---|---|---|
| SPC list, Storm Prediction Center, 1950 to 2025 | time, two positions, length, width, rating, deaths, injuries, loss | a tornado (since 2007 sometimes a part of one) |
| Storm Events, NCEI, 1950 to now | the same for each county, end time, text, who reported it, each person killed | a piece of a tornado in one county |
| Damage Assessment Toolkit, National Weather Service, mostly since 2011 | lines drawn by the surveyors, strongest wind they estimated | a line |

`SOURCES.json` has the address, the time of retrieval, the size and the SHA-256 of every file.

## 2. Time

- SPC times are Central Standard Time, except code 9 (UTC). Code 6 is not explained in the format description. Storm Events has Mountain Daylight Time for all 24 of its tornadoes that could be joined when we tested it, and all 28 fall between April and September, so it is read as that. Code 0 means unknown; Central Standard Time is assumed (flag T2).
- Storm Events times are local. The zone in the row turns them into UTC. Two entries that are no zones (`UNK`, `CSC`) count as Central.
- **An error in the SPC list, 1993 to 1995.** Outside Central time, more than half of the tornadoes of these years are exactly one hour away from Storm Events, as if the zone had been converted twice. Where a text names the clock time, it agrees with Storm Events (see [VALIDATION.md](VALIDATION.md), 5). For these 518 tornadoes Storm Events is used (flag T1). We have not found this described elsewhere.
- `begin_utc` is that of Storm Events if the two differ by less than 15 minutes, or for the reason above; else that of the SPC list (flag T3).
- End times come from Storm Events since 1996. Ends before the begin or more than six hours after it are dropped.

## 3. Joining the two lists

Done year by year, in this order:

1. **Same entry.** A row and a line that agree in minute (2), county, place (1 km), length (1%) and rating, one to one.
2. **Chains.** The remaining rows are tied together where one piece ends and the next begins. Since 1996: another county, and within 1 km and 12 minutes, or within 7 km and 1 minute. Before, where all rows of a tornado have one time: within 2.6 km, same rating, and a begin that fits a forward speed of 0.6 km a minute or more.
3. **Chains to lines.** Each chain gets a cost for each line within 75 minutes and 25 km, or in the same county within a day:

   cost = min(distance / 2 km, 6) + min(minutes / 6, 9) + min(|length| / (0.3 mi + 8%), 5) + min(|width| / (15 yd + 15%), 3) + 3 if the ratings differ + min(|deaths|, 4) + min(|injuries| / (1 + 20%), 3) + 1 if the county differs

   where |x| is the difference. The cheapest pairs win, one to one, up to a cost of 17.
4. **On the path.** A piece that is left goes to the tornado whose line it lies on, or whose end it touches (3, then 9, then 30 km), if that line still has length to spare.
5. **Exact sums.** Where tornadoes follow each other, pieces can end up with the wrong one. If exactly one set of pieces meets the length, width, rating, deaths and injuries of a line, and the present set does not, the line gets that set. Repeated until nothing changes. This changed 77 tornadoes; damage, which it does not use, agreed in 28 of 47 before and 40 of 47 after.

Rows without a partner that begin within 1.5 km and 2 minutes of a joined row repeat that entry: Storm Events keeps some old versions beside the corrected ones. They are marked (`repeats_event_id`), not counted. Other rows without a partner become tornadoes of their own since 2007 (flag J2). Before 2007 they are kept in `segments` only.

73 pairs of SPC lines since 2007 are one tornado cut at a county line (the second begins within 300 m and a minute of the end of the first, in another county). By our reading of the texts about one in ten of these is wrong (flag J4).

## 4. How sure is a join?

After Fellegi and Sunter (1969), [doi:10.1080/01621459.1969.10501049](https://doi.org/10.1080/01621459.1969.10501049). For every chain and every line within 150 minutes and 60 km or in the same county, seven features are compared: time, place, county, length, width, rating, casualties, each in two to five levels.

- How often *different* tornadoes agree is counted on pairs of which one partner is known to be another tornado (step 1).
- How often *the same* tornado agrees is estimated from the rest by expectation and maximization.
- The ratio of the two, multiplied over the features, gives the odds. Each chain has a prior of 99% to have a partner at all, shared among its candidates.

Lines that say exactly the same count as one, because it makes no difference with which of them a chain goes. The learned shares are in `linkage.json`. The features are not quite independent, so the probabilities are tested against damage ([VALIDATION.md](VALIDATION.md), 4). Pieces joined by steps 4 and 5 have no probability.

## 5. Which source wins

| Column | Rule |
|---|---|
| position, length, width, deaths, injuries | SPC list; Storm Events where the list has no such tornado. Both values are kept |
| rating | SPC list. If the pieces add up to the length in the list and one has a higher rating, that one (flag R3) |
| damage | until 1995 the loss class of the SPC list, as two limits. Since 1996 the sum of Storm Events; the SPC list where all its fields are empty |
| wind | since February 2007: the strongest in the survey texts, else that of the surveyed line, if it lies within the range of the rating |
| end, duration, county | Storm Events |

**Zero and unknown.** In the SPC list a 0 in length, width, end position and loss means "not recorded"; its format description says of losses: "Entry of 0 does not mean $0". These fields are empty here, and the status column says so. In Storm Events an empty damage field is unknown, `0.00K` is a stated zero. Deaths and injuries are given as the sources have them.

## 6. Tracks

The surveyed line where there is one. It is matched when both of its ends lie near the ends on record (0.4 km plus 0.24 km a mile, at most 2 km) within a day, one line to one tornado, or piece by piece where the survey was drawn county by county. Points closer than 15 m to the line between their neighbors are left out; `survey_lines` has all of them. Otherwise the touchdown, the county crossings that lie between the two ends, and the end. Nothing is interpolated.

## 7. Winds from texts

A rule reads "maximum winds of 130 mph" and the like. It takes speeds only inside the range of the rating, ignores ranges that only repeat the class, and words about straight-line wind, hail, radar or forward speed. All of them are judgments from damage.

## 8. Corrections

`corrections` has every record that is not as in its source, with the old and the new value.

| Rule | Records | What |
|---|---|---|
| `spc-hour` | 518 | SPC time an hour off, 1993 to 1995 |
| `one-tornado` | 73 | two SPC lines taken as one tornado |
| `repeated` | 28 | entry of Storm Events that repeats another |
| `zone-6` | 28 | time zone code 6 read as Mountain Daylight Time |
| `no-end` | 13 | end more than six hours after the begin |
| `no-place` | 7 | position outside the country |
| `rating` | 3 | rating of the first county only, in the SPC list |

## 9. Permanent numbers

`tornado_id` comes from `datasets/registry/us-tornado.csv`. A new build finds every tornado again by its numbers in the sources. One that turns out to be part of another keeps its line in the registry, with a pointer. Numbers are never used again.

## 10. What changed in the record itself

Counts, ratings, widths and damage are not comparable over the whole period. Before any trend is read from them:

- More people, phones, radar and spotters find more weak tornadoes (Verbout and others 2006, [doi:10.1175/WAF910.1](https://doi.org/10.1175/WAF910.1)).
- Ratings of the 1950s to early 1970s were given later, from newspapers, and tend to be too high (Agee and Childs 2014, [doi:10.1175/JAMC-D-13-0235.1](https://doi.org/10.1175/JAMC-D-13-0235.1)).
- Width was the mean width until 1994 and the greatest since 1995 (same paper).
- The EF scale replaced the F scale on 1 February 2007. Classes were meant to stay the same, the winds behind them did not.
- Since 2016 tornadoes that hit nothing are often left unrated (EFU) instead of EF0.
