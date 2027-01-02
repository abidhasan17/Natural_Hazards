# Other datasets, and what is different here

**How this was searched.** On 2 January 2027 with a web search, Crossref, a literature search engine, and DataCite, where DesignSafe, Zenodo, Mendeley, Harvard Dataverse, figshare, Dryad and most other repositories register their DOIs. 294 datasets there have "tornado" in the title, 64 of them at DesignSafe and 95 at Zenodo; 292 name Storm Events or the Storm Prediction Center in their description. All titles were read, and the descriptions of those that come close.

**What could not be searched:** datasets without a DOI, and the files of the Tornado Archive, whose website admits no programs. A person can open it. Until that comparison is made, nobody should call this database the first of its kind.

## What exists

| Dataset | What it is | In common | Not in it, as far as we can tell |
|---|---|---|---|
| **The Tornado Archive**, Maas and others 2024, [doi:10.1175/BAMS-D-23-0123.1](https://doi.org/10.1175/BAMS-D-23-0123.1) | More than 100,000 tornadoes worldwide, the United States back to 1680 from Grazulis' books. Its paper says that it merges the SPC list with Storm Events, piece by piece, and that the data are public | **The same two sources, joined** | A probability for each join, second choices, quality flags, a list of corrections. To be checked in its files |
| **Curated EF3 to EF5 tornadoes**, Li and others 2026, [doi:10.3389/fbuil.2026.1971791](https://doi.org/10.3389/fbuil.2026.1971791) | About 630 tornadoes of 2007 to 2025 for a machine learning study | The same three sources | Everything below EF3 and before 2007 |
| **SPC Severe Weather Database** and **Storm Events** | The sources themselves | | The join |
| **Damage Assessment Toolkit**, National Weather Service | Surveyed lines, polygons and damage points, mostly since 2011 | Lines | The join to the two lists for all tornadoes |
| **Illinois Tornado Climatology**, Barton 2026, [doi:10.5281/zenodo.22432157](https://doi.org/10.5281/zenodo.22432157) | 1,128 tornadoes in Illinois, 2007 to 2025, curated by hand, with kind of storm and environment | Tornado by tornado | The other states |
| **Debris Fallout Atlas**, Lorusso 2026, [doi:10.5281/zenodo.22754401](https://doi.org/10.5281/zenodo.22754401) | Radar signatures of lofted debris for 236 tornadoes of EF3 and more, 2011 to 2024 | Strong tornadoes | It is about radar |
| **TorNet**, Veillette and others 2025, [doi:10.1175/AIES-D-24-0006.1](https://doi.org/10.1175/AIES-D-24-0006.1) | Radar pictures with and without tornadoes, for machine learning | Uses Storm Events | It is about radar |
| **Processed Storm Events**, Liao and Walls 2024, [doi:10.7910/DVN/CIZ377](https://doi.org/10.7910/DVN/CIZ377) | Losses by kind of hazard, county and month, 1995 to 2022 | Storm Events | Single tornadoes |
| Copies and counts of the SPC list, for example Fricker 2015, [doi:10.6084/m9.figshare.1356175](https://doi.org/10.6084/m9.figshare.1356175.v1), or Nouri and Devineni 2020, [doi:10.5281/zenodo.4037564](https://doi.org/10.5281/zenodo.4037564) | The list as it was, or numbers by year and state | The SPC list | Anything joined or corrected |
| DesignSafe, 64 entries | Buildings after single tornadoes, models in tornado simulators, interviews and surveys | | No list of all tornadoes |

So joining these sources is **not new**. The Tornado Archive did it before, covers the world and reaches further back. Anyone who needs a worldwide or longer record should use it.

## What may be new here

None of the datasets above says that it has the following. The Tornado Archive remains to be compared.

1. Every join has a probability and its second choice, and is tested with information that was not used.
2. The error of one hour in the SPC list of 1993 to 1995 is found and corrected.
3. Unknown and zero are kept apart, and damage before 1996 is given as the class that it is.
4. Every change is recorded with the old value, and every tornado has a number that stays.
5. It is made for engineering: limits of loss classes, kind of width, kind of track, surveyed lines beside listed ones, and what each number may be used for.

## To do before publication

- [x] Search DataCite in all repositories
- [ ] Open tornadoarchive.com, take its file for the United States, and compare: same tornadoes, same joins?
- [ ] Ask the authors of the Tornado Archive whether they know of the hour in 1993 to 1995
