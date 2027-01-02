# Other datasets, and what is different here

**This search is not finished.** What is below was found on 2 January 2027 with a web search, Crossref and a literature search engine. DataCite, Zenodo and the DesignSafe Data Depot have not been searched directly yet. Until that is done, nobody should call this database the first of its kind.

## What exists

| Dataset | What it is | In common | Not in it, as far as we can tell |
|---|---|---|---|
| **The Tornado Archive**, Maas and others 2024, [doi:10.1175/BAMS-D-23-0123.1](https://doi.org/10.1175/BAMS-D-23-0123.1) | More than 100,000 tornadoes worldwide, the United States back to 1680 from Grazulis' books. Its paper says that it merges the SPC list with Storm Events, piece by piece, and that the data are public | **The same two sources, joined** | A probability for each join, second choices, quality flags, a list of corrections. To be checked in its files |
| **Curated EF3 to EF5 tornadoes**, Li and others 2026, [doi:10.3389/fbuil.2026.1971791](https://doi.org/10.3389/fbuil.2026.1971791) | About 630 tornadoes of 2007 to 2025 for a machine learning study | The same three sources | Everything below EF3 and before 2007 |
| **SPC Severe Weather Database** and **Storm Events** | The sources themselves | | The join |
| **Damage Assessment Toolkit**, National Weather Service | Surveyed lines, polygons and damage points, mostly since 2011 | Lines | The join to the two lists for all tornadoes |
| **TorNet**, Veillette and others 2025, [doi:10.1175/AIES-D-24-0006.1](https://doi.org/10.1175/AIES-D-24-0006.1) | Radar pictures with and without tornadoes, for machine learning | Uses Storm Events | It is about radar |
| DesignSafe | Building damage after single tornadoes (for example Nashville 2020, Quad-State 2021) | | No database of all tornadoes was found in a web search |

So joining these sources is **not new**. The Tornado Archive did it before, covers the world and reaches further back. Anyone who needs a worldwide or longer record should use it.

## What may be new here

To be confirmed when the search is complete:

1. Every join has a probability and its second choice, and is tested with information that was not used.
2. The error of one hour in the SPC list of 1993 to 1995 is found and corrected.
3. Unknown and zero are kept apart, and damage before 1996 is given as the class that it is.
4. Every change is recorded with the old value, and every tornado has a number that stays.
5. It is made for engineering: limits of loss classes, kind of width, kind of track, surveyed lines beside listed ones, and what each number may be used for.

## To do before publication

- [ ] Search DataCite for "tornado" in all repositories, DesignSafe (10.17603) and Zenodo (10.5281) above all
- [ ] Compare with the files of the Tornado Archive: same tornadoes, same joins?
- [ ] Ask the authors of the Tornado Archive whether they know of the hour in 1993 to 1995
