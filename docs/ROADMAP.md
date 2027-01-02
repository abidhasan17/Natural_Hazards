# Roadmap

From a website about natural hazards to a platform that researchers can use, cite and build upon. The order follows the development plan of January 2027. Each step has a test that says when it is done. [AUDIT.md](AUDIT.md) has the findings the numbers point to, [CHANGELOG.md](CHANGELOG.md) what was changed, [REVIEW.md](REVIEW.md) what needs a wind engineer to decide.

## Rules for every step

1. Nothing that works today may break. The website keeps its small files, its addresses and its look.
2. Full precision and the original values go into separate files under `datasets/`. The website shows rounded numbers made from the same records.
3. Every number says what it is: measured, estimated, inferred from damage, or computed by a model.
4. Unknown is not zero.
5. A correction keeps the old value, the reason and the source.
6. No reference without a check against Crossref or the publisher. No claim of novelty without a search.

## Steps

| | Step | Done when | State |
|---|---|---|---|
| 1 | **Audit** | Weak points are counted, not guessed | done |
| 2 | **Roadmap, review list, changelog** | They exist and are kept up to date | done |
| 3 | **Data infrastructure** | | |
| 3a | Source manifest: file, address, date, license, hash | `science/provenance.py` writes one, a test compares the hashes | see below |
| 3b | Permanent identifiers | A rebuild with changed sources keeps every id; tested with simulated updates | see below |
| 3c | Linkage with scores, second choices, rows without a partner | Same joins as before, all scores in the files | see below |
| 3d | Record of corrections | Every change has old value, new value, rule, reason | see below |
| 3e | Missing, zero and kinds of numbers kept apart; quality flags | A status column for each quantity where the source allows it | see below |
| 3f | Automatic tests | `pytest` covers zones, units, joins, ids, wind models, and that website and datasets agree | see below |
| 4 | **Integrated U.S. tornado database** | README, dictionary, method, validation, manifest, notebook, MATLAB script, citation; search for comparable datasets | see below |
| 5 | **Research workbench** | Own questions in the browser; the exported Python script gives the same numbers as the page | see below |
| 6 | **Wind engineering** | Extremes only from stations, with intervals and tests of fit; checked against published values | done 2 January 2027, see CHANGELOG; comparison with published extremes of single stations is open |
| 6b | Observations near an event (airports, soundings, radar) | Values equal those of the archive; the page says what they are not | tornadoes, thunderstorm wind, hurricanes and the analyses of HRRR since 2014 done 2 January 2027; ERA5 open |
| 7 | **Compound hazards** | Matching rules are stated and can be changed; association is not called causation | done 2 January 2027; drought is left out, because Storm Events has it only by month |
| 7b | Exposure (people, buildings) | Exposure then and now are kept apart | buildings of today, and people of 2020 and 2010, along tornado tracks: done 2 January 2027; roads, land use and other hazards are open |
| 8 | **Severe wind database** and **tornado wind field benchmark** | Same documents as step 4 | both release candidates 2 January 2027; search of repositories, authors and license open |

The state of each step stands in the [changelog](CHANGELOG.md), with what is left to do.

## Decisions taken

- **Files, not a server.** Everything stays static. Datasets are Parquet and CSV files with a catalog (`datasets/catalog.json`), which Python, MATLAB, R and the browser read directly. That costs nothing and cannot go down.
- **Own numbers as identifiers.** `UST-000001` carries no meaning, so nothing in it can become wrong. A registry ties it to the numbers of the sources.
- **The linkage stays, its judgment is added.** The rules in `tornado_link.py` are kept. A second, statistical method (Fellegi and Sunter 1969) gives each join a probability.
- **Extremes come from stations.** Not from storm reports.
- **No database is called new.** The search at DataCite (2 January 2027) found close relatives of each; they stand first in every `RELATED.md`. The files of the Tornado Archive have still to be compared by a person.

## Later

- **A short demo or video on the website that shows how to use it**
- Roads, land use and elevation along tornado tracks, beside the buildings and people that are there now
- Terrain and land cover around stations, to bring winds to standard exposure
- ERA5 for events before 2014. A browser cannot do it: one hour of wind, temperature and humidity on all levels is about 400 MB in the open copies. A job could take out the profiles for chosen events once (REVIEW, 35)
- A record of wind tunnel and field campaigns that are open on DesignSafe, linked to the events they belong to
