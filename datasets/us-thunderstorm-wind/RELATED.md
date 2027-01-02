# Other datasets, and what is different here

**How this was searched.** On 2 January 2027 with a web search, Crossref, and DataCite, where DesignSafe, Zenodo, Mendeley, Harvard Dataverse, figshare, Dryad and most other repositories register their DOIs: 480 datasets with thunderstorm wind, severe wind, derecho, downburst or microburst in the title, 292 that name Storm Events or the Storm Prediction Center in their description. All titles were read, and the descriptions of those that come close. Datasets without a DOI cannot be found this way.

| | What it is | In common | Different here |
|---|---|---|---|
| **SPC Severe Weather Database** and **Storm Events** | The sources themselves | | The pairs, corrections and flags |
| **Edwards, Allen and Carbin 2018**, [doi:10.1175/JAMC-D-17-0306.1](https://doi.org/10.1175/JAMC-D-17-0306.1) | 150,423 filtered gusts of 2006 to 2015, 15,183 of them measured, to compare measured and estimated ones | The idea that the two must be kept apart is theirs | All years, both lists, every change listed |
| **Tirone and others 2024**, [doi:10.1175/BAMS-D-22-0268.1](https://doi.org/10.1175/BAMS-D-22-0268.1) | Machine learning gives the probability that a report was caused by wind of 50 knots or more | Same question: which reports can be trusted? | No such probability here. Use theirs for it |
| **Smith and others 2013**, [doi:10.1175/WAF-D-12-00096.1](https://doi.org/10.1175/WAF-D-12-00096.1) | Measured severe gusts at airports, 2003 to 2009, with the kind of storm from radar | Measured gusts | The kind of storm is not here |
| **Li, Geiss, Feng and Leung 2024**, [doi:10.5281/zenodo.10884046](https://doi.org/10.5281/zenodo.10884046) | Derechos east of the Rocky Mountains, 2004 to 2021, from tracked storm systems, bow echoes on radar and hourly gusts | Severe wind | Events of whole storms, found without reports |
| **Lombardo and Zickar 2020**, [doi:10.17603/ds2-2xe8-by36](https://doi.org/10.17603/ds2-2xe8-by36) | Gusts over 25 knots at airports, for extreme wind climatology | Thunderstorm gusts | Reports of all kinds, not an instrument record. For extremes theirs is the right kind of data |
| **Elnahla, Guo and Wu 2026**, [doi:10.17603/ds2-rmt3-h138](https://doi.org/10.17603/ds2-rmt3-h138) | 1.2 million wind events at 923 airports through 2025, sorted into thunderstorm, non-thunderstorm and tropical cyclone | Uses storm reports to find thunderstorms | The same: reports, not instruments |
| **Liao and Walls 2024**, [doi:10.7910/DVN/CIZ377](https://doi.org/10.7910/DVN/CIZ377) | Losses by kind of hazard, county and month from Storm Events, 1995 to 2022 | Storm Events | Single reports |

How much people overestimate wind was measured by Miller and others 2016, [doi:10.1175/JAMC-D-15-0259.1](https://doi.org/10.1175/JAMC-D-15-0259.1).

## What may be new here

No dataset in the search says that it has the following:

1. The two lists are paired report by report, with the number of false pairs tested.
2. The wrong time zones of 1992 (Storm Events) and 2004 (SPC list) are found and corrected, with airports as witnesses.
3. Speeds typed in miles per hour instead of knots are found through the texts.
4. Reports beside a tornado or in a tropical cyclone are marked.

## To do before publication

- [x] Search DataCite in all repositories
- [ ] Ask the Storm Prediction Center whether the zone of 2004 is known there
