# What needs a decision or a judgment by a researcher

Things that should not be settled by code or by an assistant. Each says what was done for now.

## Before the tornado database is published

1. **Judge 200 joins.** `datasets/us-tornado/review/joins_to_judge.csv` shows both entries side by side, in five groups of 40. Two columns are empty: right or wrong, and a note. An hour or two of work. With the result the validation can state an error rate that a person stands for. *For now: read once by an AI assistant, which says little.*
2. **The hour in 1993 to 1995** (AUDIT, F3). The evidence is strong: 25 texts for, none against. It would be good to tell the Storm Prediction Center before publishing it. *For now: corrected, flagged T1, both times kept.*
3. **Two SPC lines taken as one tornado** (73 pairs, flag J4). About one in ten is wrong by our reading of the texts. Should they stay joined? *For now: joined, as on the website since December 2026.*
4. **Authors, affiliation, ORCID, license.** CITATION.cff has placeholders. Proposed: CC BY 4.0 for data, or ODC-By 1.0, which most datasets at DesignSafe have ([PUBLISHING.md](PUBLISHING.md)), and MIT for code. The repository has no license at all yet, so nobody may legally reuse the code.
5. **Which questions on DesignSafe?** A published dataset there belongs to a project with a type (experiment, field research, other). "Other" fits best. Please check with the curators.

6. **The hour in the wind list of 2004** (AUDIT, F11). 33 of 37 airports say that Storm Events is right, none that the list is. Worth telling the Storm Prediction Center together with the other one. *For now: corrected, flagged T1 and T2.*

## Research workbench

7. **Run one MATLAB export in MATLAB.** The computing part is tested in GNU Octave. Loading (`websave`, `parquetread`) and drawing could not be tried here.
8. **The years with which the tables begin.** Steadier years are a judgment: tornadoes 1995, measured gusts 2006, cyclones 1980, earthquakes 1965, and so on (`science/tables.py`, field `start`). Do you agree?
9. **Intervals from whole years drawn again.** They allow for outbreaks inside a year, but take the years as independent of each other. For series with long memory they are too narrow. Good enough for a workbench?

## Gusts at airports

12. **Look at 50 gusts that were taken out.** From 40 knots on a gust needs a witness outside the instrument (`datasets/station-wind/METHODOLOGY.md`, 4). The limits come from looking at known storms and known failures, not from statistics. Among those taken out there must be real downbursts that nobody reported. Would you draw the limits elsewhere?
13. **Same factor for thunderstorm gusts?** The change of the sensors is measured in large-scale wind and applied to all gusts. A faster sensor may gain more in a short gust. *For now: applied to all, the reported value stands beside it.*
14. **"Large-scale" is everything without thunder and without a cyclone.** Dry downbursts are in it. Cook (2023) sorts gusts by their shape instead. With the one-minute curves this could be done here for gusts of 50 knots and more. Worth it?
15. **Height and terrain are not corrected.** Not all instruments stand at 10 m, and some are sheltered. Cook (2022, 10.1002/wea.4131) classified the shelter of 864 stations. Should we ask him for the classes?
16. **Is a page with return levels of single airports right at all?** It says in several places that nothing on it is a design wind speed. Is that clear enough for a student who is in a hurry?
17. **Compare with your own code.** The fits agree with SciPy, with a textbook case and with each other in three languages. A comparison with a program that you trust for wind would be worth more.

## Hurricanes at airports

33. **Should the wind model know land?** Airports measure 82% of its gust over open water, and the wind comes from 7° further inward (`datasets/station-wind/VALIDATION.md`). The page shows both side by side and leaves the model as it is. Would you rather have a roughness model in it, as in Done and others (2020), or a choice "gust at an airport"?
34. **Missing peaks.** In more than half of the passages in which the model has 80 knots or more, the wind record has a gap around the peak. The page on wind engineering names these storms but does not fill them in. Would you treat such a year as censored (at least as strong as the last gust on record), leave it out, or fill it from the model with its error?

35. **Which old events deserve ERA5?** The weather model HRRR shows the air around events since 2014. Before that there is only ERA5, with cells of 31 km. Taking out the profile for one event means reading about 400 MB. For the 621 tornadoes of F4 and F5 before the middle of 2014 that is about 250 GB, for the 11,885 of F2 and more nearly 5,000 GB. Which list would you take, and is 31 km good enough for you?

## The report for an address

30. **What is near?** Hurricanes count within 100 km, tsunamis within 25 km, volcanoes within 200 km, tornadoes and gusts within 25 miles unless the reader changes it. Would you choose other distances?
31. **The strongest wind of a hurricane** is the one of the storm, not of the place. A wind at the place needs the wind radii, which exist since 2004 in full. Worth adding for these years?
32. **Chance of a tornado at a point:** all damage paths within the circle since 1980, after Thom (1963). Is the circle of 25 miles too small for places with few tornadoes?

## The benchmark for tornado wind models

25. **Inflow angle.** The website's model turns the wind 30° inward. Fallen trees fit better with 45° to 75°. Should the model change, or do the trees show something else, for example that they break before the strongest wind arrives?
26. **When does a tree fall?** The score takes the direction of the strongest wind. Would you rather take the moment when the wind first reaches a certain speed?
27. **100 m for a surveyed line.** That is assumed, not measured. Do you have tracks from radar or aerial photographs to compare?
28. **Is the split fair?** Half of the tornadoes by chance. Should large outbreaks stay on one side?
29. **Your own model.** The benchmark was made so that you can put your own wind field through it. What would you need that is missing?

## Compound hazards

20. **Is "usual" the right comparison?** Cases are compared with the same county and calendar day in other years. That takes out place and season, not years with many storms of all kinds (such as El Niño winters). Good enough, or should such years be compared with each other?
21. **Ice and wind.** Gusts of 30 knots and more follow a third of all ice storms within three days, no more often than usual. Measured at airports within 60 km, with reports of ice by zone. Does this fit what you know from the design of lines?
22. **Zones of today for reports of 1996.** Outlines of older zones were not found. About 3% were matched by name. Do you know a source?

23. **Buildings by recorded width.** The greatest width is used along the whole path, so the number of buildings is an upper limit. Is there a shape of the width along the path that you would trust instead?
24. **Losses in prices of 2024** are corrected for prices only. Would you also want them corrected for growth in people and wealth, as Simmons and others (2013) did for tornadoes? That needs county data since 1950.

## The air around an event

18. **Which balloon counts?** The page offers the nearest ones in space and time and always says how far and how old they are. For a climatology of tornado environments fixed limits would be needed (Potvin and others 2010). Which would you take?
19. **Name the cold air?** A fall of 4 °C within 20 minutes with a gust is called "a gust front or a downdraft". Rear-flank downdraft and outflow cannot be told apart from one station. Is the wording careful enough?

## Tornado winds and widths

10. **Width of old tornadoes.** Mean until 1994, greatest since. Agee and Childs (2014) adjust for it. We do not: the value is marked instead (W2). Is that the right choice for your work?
11. **Wind from texts.** A rule reads speeds from the words of the surveys and only takes those inside the range of the rating. That hides surveys that contradict their own rating. Should such cases be kept and flagged?
