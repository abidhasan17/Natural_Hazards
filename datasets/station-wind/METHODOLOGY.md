# How the gusts at airports are made

Code: `science/station_wind.py`, `science/gust_shape.py`, `science/extremes.py`. Nothing was typed in or changed by hand.

## 1. Airports

Automated stations in the United States and its territories that were open at the beginning of 1998 and at the end of 2024 by the station history of the Integrated Surface Database, and have at least ten years with a daily gust on 347 days or more. Mount Washington is left out.

## 2. Two archives of the same instrument

**Daily archive.** NOAA's Global Historical Climatology Network Daily has the strongest gust of each day (WSF5), its direction (WDF5), the strongest two-minute wind (WSF2), the mean wind (AWND) and whether there was thunder (WT03). Values with a quality flag are dropped. A two-minute wind above the gust is impossible and is dropped too (131 days, 60 of them in 1997).

**Coded reports.** In the reports of each hour (METAR), the remark `PK WND 28056/2217` means 56 knots from 280 degrees at 22:17 UTC, and `TSB05E30` thunder from minute 5 to minute 30. The body of a report has the wind of the minutes before it.

The daily archive has the gust but no time, the reports have the time but are incomplete, above all from 1997 to 2003. So both are used:

| `evidence` | |
|---|---|
| both archives | the daily gust and the strongest coded peak differ by less than about 4 knots |
| daily archive and wind in the reports | no such peak, but the wind in a report of that day is at least 60% of the gust |
| coded report | the coded peak is supported by the wind in the reports, or came with thunder. The day may have had a stronger gust |
| daily archive only | no reports on that day; only up to 60 knots |
| doubtful | the two contradict each other, or only one has it and nothing supports it |

## 3. Kind of storm

- **Tropical cyclone:** the center of a cyclone of 34 knots or more, or of what became of it within a day, was within 300 km in the hour of the gust (IBTrACS, hourly positions between the known ones).
- **Thunderstorm:** thunder at the airport within 60 minutes of the gust, as Lombardo, Main and Simiu (2009) did. Where the reports have no thunder on a day with thunder in the daily archive, the daily archive decides.
- **Large-scale:** everything else.

## 4. Witnesses

Broken sensors report 134 knots on quiet days, sometimes for months, and both archives carry it. From 40 knots on, a gust counts only if the strongest two-minute wind of the day is at least 45% of it (or missing) and at least one of these is true:

| `witness` | |
|---|---|
| neighbor | one of the five nearest airports within 250 km has at least 60% of it on that day, and that gust is itself believable |
| storm report | a report of thunderstorm wind within 50 km on that day with at least 70% of it; a report of damage counts as 50 knots |
| high wind | Storm Events has high wind, strong wind, a winter storm, a blizzard or a tropical storm in the state on that day with at least 75% of it; without a speed it counts as 48 knots |
| cyclone | a tropical cyclone within 300 km, up to 130 knots |
| steady wind | the mean of the whole day is at least 30% of it; only up to 80 knots, because it comes from the same instrument |

The limits were chosen by looking at known storms and known failures. They are judgment, not statistics. Gusts that fail stay in the table with `doubtful` = true.

Near a tropical cyclone the day itself may be incomplete, because power or instrument failed, and its two-minute wind then says nothing. There a gust counts if a neighbor has 60% of it and either the report itself or that two-minute wind does. Twelve gusts were saved by this, one was not: 125 knots at Albany in 2006, with 22 knots in the report.

## 5. Changes of the instrument

A gust depends on how fast an instrument reacts and over how many seconds it averages. A two-minute wind hardly does. So on days with large-scale wind of 30 to 50 knots the ratio of gust to two-minute wind describes the instrument and its place. For each airport the series of these days is cut where the two sides differ most, again and again, as long as the cut is beyond doubt (t above 6, at least 2%, at least 40 days on each side). Within each piece the instrument is taken as constant.

The piece that holds July 2013 is the reference. `factor` is its ratio divided by that of the piece, and `adjusted_kt` is the gust times `factor`. So all gusts are brought to the sonic sensors with 3-second gusts of about 2010 to 2016.

Two waves stand out: 2005 to 2009, when sonic sensors replaced cups and 5-second gusts became 3-second gusts (here +5.6% in the median), and 2017 to 2024 (+8.2%). DeGaetano, Spaccio and Fernández-Cabán (2026) found the same two with another method in one-minute data and give 5% to 7% for each; they trace the second to a largely undocumented change of the model of sonic sensor that began in 2018.

Limits: the factor comes from large-scale wind and is used for thunderstorm gusts as well. A faster sensor may gain more in a short gust, so thunderstorm gusts may be adjusted too little.

## 6. The wind minute by minute

Data set 6405 of NCEI has for every minute the two-minute mean and the strongest 5 seconds (3 seconds since the sonic sensors), each with direction. For gusts of 50 knots and more with a witness and a known minute, the hour before and after was read: all from thunderstorms and tropical cyclones, of those in large-scale wind 3,000 drawn by a checksum of airport and time, and the five strongest of each airport. A gust is kept if at least 100 of 121 minutes are there and the strongest minute is within 3 knots of the gust. The archive has gaps: nearly all of 2000 to 2004 is missing, and some whole months later.

Measures: see DATA_DICTIONARY.csv, table `shapes`. Cook (2022) describes false values in this archive before 2014. Here every curve is anchored to a gust that the daily archive confirms; single false minutes beside it are still possible.

## 7. Extreme value analysis

In `extremes.py` and its twins in MATLAB and JavaScript, tested against each other.

- **Yearly maxima** of the complete years, or **peaks over a threshold**: independent storms, at least 12 hours apart for thunderstorms and 4 days for all others, the strongest gust of each.
- **Distributions** by L-moments (Hosking 1990): Gumbel, GEV (Hosking, Wallis and Wood 1985), Gumbel of the squared speed, exponential and generalized Pareto (Hosking and Wallis 1987).
- **Mixed climates:** for peaks each kind of storm has its own fit. The kinds are taken as independent, so the chances of a year without an exceedance are multiplied (Gomes and Vickery 1978).
- **Intervals:** 1,000 samples drawn from the fitted distribution, fitted again (parametric bootstrap; Kyselý 2008). They hold the chance in the sample, not the doubt about the distribution.
- **Goodness of fit:** Anderson and Darling's distance, its probability from the same samples.

## 8. Tropical cyclones, and the wind model of the website

`science/cyclone_gusts.py`. A row of `cyclones` is one storm at one airport. Counted are the whole local days on which the center was within 300 km, while the storm was tropical or subtropical and had 34 knots or more. The measured gust is the strongest of these days that is not doubtful. Days with less than 30 knots come from the daily archive, so weak winds are not left out.

Beside it stands the wind of the model that the website shows: a Holland (1980) profile on the best track of IBTrACS, with the reported radii where there are any, the motion of the storm, and an inflow of 22.6 degrees (Zhang and Uhlhorn 2012). It gives the one-minute wind at 10 m over open water. Times 1.11 that is a 3-second gust at sea (Harper, Kepert and Ginger 2010). It knows neither land nor terrain. Models that do are described by Vickery and others (2009) and Done and others (2020).

The test uses passages where the model has gusts of 50 knots and more, the record has no gap of 3 hours or more around the peak, and the gust is adjusted to the instrument of today. What it gives stands in VALIDATION.md. Two limits: the best track was drawn by people who had seen some of these gusts, and "within 300 km" leaves out the far rain bands.

## References

Done, J. M., and others, 2020: Modelling global tropical cyclone wind footprints. *Nat. Hazards Earth Syst. Sci.*, 20, 567–580, doi:10.5194/nhess-20-567-2020.
Harper, B. A., J. D. Kepert and J. D. Ginger, 2010: Guidelines for converting between various wind averaging periods in tropical cyclone conditions. WMO/TD-No. 1555.
Holland, G. J., 1980: An analytic model of the wind and pressure profiles in hurricanes. *Mon. Wea. Rev.*, 108, 1212–1218.
Vickery, P. J., and others, 2009: A hurricane boundary layer and wind field model for use in engineering applications. *J. Appl. Meteor. Climatol.*, 48, 381–405, doi:10.1175/2008JAMC1841.1.
Zhang, J. A., and E. W. Uhlhorn, 2012: Hurricane sea surface inflow angle and an observation-based parametric model. *Mon. Wea. Rev.*, 140, 3587–3605, doi:10.1175/MWR-D-11-00339.1.

Cook, N. J., 2022: Curating the TD6405 database of 1-min interval wind observations across the USA for use in Wind Engineering studies. *J. Wind Eng. Ind. Aerodyn.*, 224, 104961, doi:10.1016/j.jweia.2022.104961.
Cook, N. J., 2022: Locating the anemometers of the US ASOS network and classifying their local shelter. *Weather*, 77, 256–263, doi:10.1002/wea.4131.
Cook, N. J., 2023: Impact of ASOS real-time quality control on convective gust extremes in the USA. *Meteorology*, 2, 276–294, doi:10.3390/meteorology2020017.
DeGaetano, A. T., J. Spaccio and P. L. Fernández-Cabán, 2026: Detection and documentation of discontinuities in annual gust factor time series at U.S. observing sites. *J. Appl. Meteor. Climatol.*, 65, 299–309, doi:10.1175/JAMC-D-25-0168.1.
Gomes, L., and B. J. Vickery, 1978: Extreme wind speeds in mixed wind climates. *J. Wind Eng. Ind. Aerodyn.*, 2, 331–344, doi:10.1016/0167-6105(78)90018-1.
Hosking, J. R. M., 1990: L-moments. *J. R. Stat. Soc. B*, 52, 105–124, doi:10.1111/j.2517-6161.1990.tb01775.x.
Hosking, J. R. M., and J. R. Wallis, 1987: Parameter and quantile estimation for the generalized Pareto distribution. *Technometrics*, 29, 339–349, doi:10.1080/00401706.1987.10488243.
Hosking, J. R. M., J. R. Wallis and E. F. Wood, 1985: Estimation of the generalized extreme-value distribution by the method of probability-weighted moments. *Technometrics*, 27, 251–261, doi:10.1080/00401706.1985.10488049.
Kyselý, J., 2008: A cautionary note on the use of nonparametric bootstrap for estimating uncertainties in extreme-value models. *J. Appl. Meteor. Climatol.*, 47, 3236–3251, doi:10.1175/2008JAMC1763.1.
Lombardo, F. T., J. A. Main and E. Simiu, 2009: Automated extraction and classification of thunderstorm and non-thunderstorm wind data for extreme-value analysis. *J. Wind Eng. Ind. Aerodyn.*, 97, 120–131, doi:10.1016/j.jweia.2009.03.001.
