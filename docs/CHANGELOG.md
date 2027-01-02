# Changelog of the platform

Newest first. F and M numbers are the findings in [AUDIT.md](AUDIT.md). Datasets have their own version history.

## 2 January 2027, stage 1: data infrastructure and the tornado database

**Corrected on the website**

- 546 tornadoes begin an hour earlier or later than before: 518 of 1993 to 1995, where the list of the Storm Prediction Center is off (F3), and 28 older ones whose time zone code we had read wrongly (F4).
- Nine tornadoes were counted twice, because Storm Events keeps some entries in an old and a corrected version. Eleven pieces that had hung on a neighbor are tornadoes of their own. 74,605 in all.
- 77 tornadoes have the right county pieces now. Two of 12 March 2006 in Illinois had swapped theirs.
- Four tornadoes have the damage that only the SPC list knows.
- `tornadoes-us.csv` has full precision, empty fields instead of zeros, limits of the loss classes, and quality flags (F1, F8).
- Places in Puerto Rico are no longer called counties. Times in Guam and Samoa are read rightly.

**New**

- `datasets/us-tornado`: the integrated tornado database, version 0.9.0, with dictionary, method, validation, sources with hashes, examples and a review sheet.
- Permanent numbers for tornadoes (`datasets/registry`). Addresses of pages do not change any more when the sources do; old ones and those of later pieces lead to the right page (F5).
- The linkage keeps its scores and second choices, and every join has a probability (F2).
- A record of all corrections (F7) and of all source files (M2).
- 51 automatic tests (M1).

**Unchanged:** the files the website reads, except for the values above; all other lists.
