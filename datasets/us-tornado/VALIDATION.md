# Validation

Version 0.9.0. Written by `science/validate_us_tornado.py` from the data; `validation.json` has the same numbers.

Most of these tests use information that neither the joining rules nor the probabilities look at. **Agreement between the two lists is not used as a proof of accuracy**: the older part of Storm Events was filled from the SPC list, and since 1996 both come from the same weather offices.

## 1. Nothing is lost and nothing is counted twice

|  | In the source | Here |
|---|---|---|
| Lines of the SPC list, each in exactly one tornado | 73,458 | all |
| Deaths in the SPC list | 6,341 | 6,341 |
| Injuries in the SPC list | 99,311 | 99,311 |
| Rows of Storm Events that belong to a tornado | 81,788 | 81,465 |

323 rows of Storm Events belong to no tornado. They are in `segments` with an empty `tornado_id`: entries that repeat another one, and rows from before 2007 without a partner. 60 tornadoes are rated F5 or EF5.

## 2. Does the tornado go on where the office says it does?

Since 2006 a row can name the county into which the tornado moves on. The joining does not use that field.

- 3,755 rows name a next county. For 3,731 there is a row in that county within two hours, and 3,632 (97.35%) are joined with it.
- Of the others, only 18 touch the next piece (2 km, 5 minutes). Counting those as missed, **99.51%** of the crossings are found. They carry the flag J5 and a number in `maybe_same_as`.
- The other way round: of 2,810 tornadoes of several rows since 2008, 97.12% are confirmed by the field. In most of the rest the field is empty.

## 3. How often does a wrong partner look right?

Every tornado of the SPC list was moved away, so that no true partner is left, and the lists were joined again. What still finds a partner is a wrong join.

| Moved | Rows | Joined | Share |
|---|---|---|---|
| 0.7 degrees north | 28,080 | 1,127 | 4.01% |
| 0.9 degrees east | 28,080 | 1,710 | 6.09% |
| a week later | 28,080 | 107 | 0.38% |

The first two stay on the same busy days, where other tornadoes are near. That is the worst case, for a row whose true partner is missing from the list. Nearly all rows have one.

## 4. Is the probability honest?

Joins by rule have a probability (see [METHODOLOGY.md](METHODOLOGY.md)). Neither the rules nor the probability look at damage. So where a join is right, the damage in the two lists should agree more often than by chance, and more so for higher probabilities. Tornadoes since 1996 with a loss in both:

| Probability | Tornadoes | Damage agrees | By chance |
|---|---|---|---|
| 0 to 0.5 | 45 | 64.44% | 4.44% |
| 0.5 to 0.9 | 14 | 78.57% | 0.0% |
| 0.9 to 0.99 | 63 | 58.73% | 4.76% |
| 0.99 to 0.999 | 155 | 77.42% | 2.58% |
| 0.999 to 1 | 2,788 | 94.15% | 3.34% |

Even the joins with a low probability agree far more often than by chance: most of them are right, and the probability is too low for them. From the probabilities alone, 220.7 of 16,417 joins by rule are expected to be wrong, 1.34%. Taken with this table, that is rather too many than too few.

## 5. The clock

2,053 texts name a clock time with its zone. 90.7% of them lie within 15 minutes of `begin_utc` (many of the others speak of a later moment of the same tornado).

For 31 of the tornadoes with flag T1, where the two lists are an hour apart, a text names the time: 25 agree with the time used here, 0 with the SPC list.

## 6. Does the touchdown lie in the county it is said to lie in?

| Years | Tornadoes | Inside | Within 2 km | More than 10 km away |
|---|---|---|---|---|
| 1950 to 1992 | 31,930 | 92.12% | 96.02% | 668 |
| 1993 to 1995 | 3,469 | 92.51% | 96.92% | 52 |
| 1996 to 2006 | 13,859 | 93.39% | 97.75% | 83 |
| 2007 to 2025 | 24,129 | 97.94% | 99.59% | 39 |

Outlines are at a scale of 1:10 million, so a few hundred meters mean nothing. Positions more than 5 km outside carry the flag P3.

## 7. Listed ends against the surveyed line

For 10,817 tornadoes there is one line drawn by the surveyors. Half of the listed touchdowns are within 0.005 km of its end, nine in ten within 0.27 km. The lengths differ by less than 0.237 miles in nine of ten. The widths are equal in 94.3%.

Keep in mind that lines were only matched when both ends lie within 2 km of the ends on record, so larger differences cannot show up here.

## What is not validated

- **Ratings and winds.** They are judgments from damage. No independent measurement exists for nearly all tornadoes. Mobile radar found winds 1.2 to 1.5 classes higher than the rating (Wurman and others 2021, [doi:10.1073/pnas.2021535118](https://doi.org/10.1073/pnas.2021535118)).
- **Widths and lengths before 1995**, and everything about tornadoes that nobody reported.
- **The joins by a person.** `review/joins_to_judge.csv` has 200 of them, drawn at random in five groups, with both entries side by side and two empty columns for a verdict. We read the 40 doubtful ones. Most are right; the two that were not led to the last step of the method (exact sums). That reading was done by an AI assistant and does not replace a judgment by a tornado or wind engineering researcher.
