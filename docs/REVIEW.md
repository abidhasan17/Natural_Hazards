# What needs a decision or a judgment by a researcher

Things that should not be settled by code or by an assistant. Each says what was done for now.

## Before the tornado database is published

1. **Judge 200 joins.** `datasets/us-tornado/review/joins_to_judge.csv` shows both entries side by side, in five groups of 40. Two columns are empty: right or wrong, and a note. An hour or two of work. With the result the validation can state an error rate that a person stands for. *For now: read once by an AI assistant, which says little.*
2. **The hour in 1993 to 1995** (AUDIT, F3). The evidence is strong: 25 texts for, none against. It would be good to tell the Storm Prediction Center before publishing it. *For now: corrected, flagged T1, both times kept.*
3. **Two SPC lines taken as one tornado** (73 pairs, flag J4). About one in ten is wrong by our reading of the texts. Should they stay joined? *For now: joined, as on the website since December 2026.*
4. **Authors, affiliation, ORCID, license.** CITATION.cff has placeholders. Proposed: CC BY 4.0 for data, MIT for code. The repository has no license at all yet, so nobody may legally reuse the code.
5. **Which questions on DesignSafe?** A published dataset there belongs to a project with a type (experiment, field research, other). "Other" fits best. Please check with the curators.

6. **The hour in the wind list of 2004** (AUDIT, F11). 33 of 37 airports say that Storm Events is right, none that the list is. Worth telling the Storm Prediction Center together with the other one. *For now: corrected, flagged T1 and T2.*

## Research workbench

7. **Run one MATLAB export in MATLAB.** The computing part is tested in GNU Octave. Loading (`websave`, `parquetread`) and drawing could not be tried here.
8. **The years with which the tables begin.** Steadier years are a judgment: tornadoes 1995, measured gusts 2006, cyclones 1980, earthquakes 1965, and so on (`science/tables.py`, field `start`). Do you agree?
9. **Intervals from whole years drawn again.** They allow for outbreaks inside a year, but take the years as independent of each other. For series with long memory they are too narrow. Good enough for a workbench?

## Wind engineering

10. **Width of old tornadoes.** Mean until 1994, greatest since. Agee and Childs (2014) adjust for it. We do not: the value is marked instead (W2). Is that the right choice for your work?
11. **Wind from texts.** A rule reads speeds from the words of the surveys and only takes those inside the range of the rating. That hides surveys that contradict their own rating. Should such cases be kept and flagged?
