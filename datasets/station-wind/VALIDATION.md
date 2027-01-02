# Gusts at airports: how well do they hold?

Made by `science/validate_station_wind.py`. Every number below is computed there and also in `validation.json`.

## Against the storm reports of the National Hurricane Center

The reports have tables of the strongest two-minute wind and gust at airports, put together by people. They were not used here.
624 gusts of 34 knots and more in 71 reports could be read without doubt. 88.6% are the same within 1.5 knots,
90.7% within 3. Of the 68 gusts of 65 knots and more it is 94.1%. Here 34 are lower by more than 3 knots and 24 higher.
Reasons seen: the day here ends at midnight local standard time and the gust came on the day before or after, when the center was more
than 300 km away; the daily archive has a gap and the coded report does not hold the strongest gust; the report used incomplete data.
All comparisons: `review/storm-reports.csv`. The strongest ones:

| Storm | Airport | Report, kt | Here, kt |
|---|---|---|---|
| Laura 2020 | KLCH | 116 | 116 |
| Rita 2005 | KBPT | 91 | 91 |
| Charley 2004 | KMCO | 91 | 91 |
| Milton 2024 | KSPG | 88 | 88 |
| Wilma 2005 | KPBI | 88 | 88 |
| Ivan 2004 | KPNS | 87 | 87 |
| Milton 2024 | KTPA | 83 | 83 |
| Ike 2008 | KBPT | 83 | 83 |
| Delta 2020 | KLCH | 83 | 82 |
| Irma 2017 | KEYW | 82 | 82 |
| Dennis 2005 | KPNS | 81 | 81 |
| Wilma 2005 | KMIA | 80 | 80 |

The 58 that differ by more than 3 knots have not been looked at one by one.

## The two archives of NOAA against each other

Of 636,999 days with a gust of 30 knots and more, 92.4% have the same gust in the daily archive and in the coded
reports. The two come from the same instrument, so this tests the transmission and the reading, not the instrument.

## Against one-minute data

For 6,288 gusts of 50 knots and more the one-minute data were read. Only those whose strongest minute is within 3 knots of the gust
were kept; of them 99.3% agree within 1 knot and 96.2% within one minute.

## What the witness rule takes out

Share of gusts without any sign outside the instrument, by strength: 40 to 50 kt 5.0%, 50 to 60 kt 8.4%, 60 to 70 kt 24.8%, 70 to 80 kt 64.8%, 80 to 100 kt 92.7%, over 100 kt 99.9%.
The strongest value in the archives is 218 knots, the strongest that is kept 116 (Lake Charles, Hurricane Laura). Among the gusts taken out there are
surely some real ones, above all at passes and on coasts without a neighbor, and in small downbursts that nobody reported.

## Instruments

Mean yearly maximum of 179 airports with at least 27 years, in knots in ten years (Sen's slope, 95% interval):
as reported 2.52 (1.82 to 3.15), two-minute wind 0.18 (-0.19 to 0.5), adjusted 0.34 (-0.17 to 0.8).
The adjustment uses the ratio of gust to two-minute wind on windy days, not the yearly maxima. That the trend of the maxima disappears
with it is therefore a test, although not an independent one: both use the two-minute wind as the steady measure.
