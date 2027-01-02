# Other datasets, and what is different here

**This search is not finished.** What is below was found on 2 January 2027 with a web search and Crossref. DataCite, Zenodo and the DesignSafe Data Depot have not been searched directly yet. Until that is done, nobody should call this database the first of its kind.

| | What it is | In common | Different here |
|---|---|---|---|
| **SPC Severe Weather Database** and **Storm Events** | The sources themselves | | The pairs, corrections and flags |
| **Edwards, Allen and Carbin 2018**, [doi:10.1175/JAMC-D-17-0306.1](https://doi.org/10.1175/JAMC-D-17-0306.1) | 150,423 filtered gusts of 2006 to 2015, 15,183 of them measured, to compare measured and estimated ones | The idea that the two must be kept apart is theirs | All years, both lists, every change listed |
| **Tirone and others 2024**, [doi:10.1175/BAMS-D-22-0268.1](https://doi.org/10.1175/BAMS-D-22-0268.1) | Machine learning gives the probability that a report was caused by wind of 50 knots or more | Same question: which reports can be trusted? | No such probability here. Use theirs for it |
| **Smith and others 2013**, [doi:10.1175/WAF-D-12-00096.1](https://doi.org/10.1175/WAF-D-12-00096.1) | Measured severe gusts at airports, 2003 to 2009, with the kind of storm from radar | Measured gusts | The kind of storm is not here |
| **Lombardo, Main and Simiu 2009**, [doi:10.1016/j.jweia.2009.03.001](https://doi.org/10.1016/j.jweia.2009.03.001) | How to take thunderstorm gusts from airport records for extreme values | | Reports, not an instrument record. For extremes their way is the right one; see `datasets/station-wind` |
| DesignSafe | | | No database of all thunderstorm wind reports was found in a web search |

How much people overestimate wind was measured by Miller and others 2016, [doi:10.1175/JAMC-D-15-0259.1](https://doi.org/10.1175/JAMC-D-15-0259.1).

## What may be new here

To be confirmed when the search is complete:

1. The two lists are paired report by report, with the number of false pairs tested.
2. The wrong time zones of 1992 (Storm Events) and 2004 (SPC list) are found and corrected, with airports as witnesses.
3. Speeds typed in miles per hour instead of knots are found through the texts.
4. Reports beside a tornado or in a tropical cyclone are marked.

## To do before publication

- [ ] Search DataCite, DesignSafe and Zenodo
- [ ] Ask the Storm Prediction Center whether the zone of 2004 is known there
