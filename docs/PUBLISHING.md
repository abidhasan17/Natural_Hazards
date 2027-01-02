# Publishing the datasets with a DOI

Everything is prepared except what only the authors can do: say who they are, choose the license, log in, and press "Publish". That last step cannot be undone. A published version stays for good; a correction becomes a new version with a DOI of its own.

The steps for Zenodo were compared with its help pages on 2 January 2027 ([new upload](https://help.zenodo.org/docs/deposit/create-new-upload/), [reserving a DOI](https://help.zenodo.org/docs/deposit/describe-records/reserve-doi/)). Nobody has gone through them with these files yet. For DesignSafe only the outline is known; its own [guide](https://www.designsafe-ci.org/user-guide/curating/guides/) has the details.

## Before

1. **Who and under which license?** Copy `datasets/authors.example.json` to `datasets/authors.json` and fill it in. Two fit. Both let everybody use the data who names you; the legal texts differ, and this is not legal advice.
   - `ODC-By-1.0`, Open Data Commons Attribution: made for databases, and what most datasets at DesignSafe carry (289 of the newest 463 with a license, by DataCite on 2 January 2027).
   - `CC-BY-4.0`, Creative Commons Attribution: better known, and the one the texts propose so far. At DesignSafe 144 of those 463 have it.

   One license for all five keeps it simple. If three of them go to DesignSafe, ODC-By is the natural choice.
2. **Look at what is open.** Each README ends with a list. For the tornado database: judge the 200 joins in `review/joins_to_judge.csv`. For all: RELATED.md names the closest other datasets. Read those first, the reviewers will know them.
3. Run

   ```bash
   python science/publish.py
   ```

   It writes names and license into the documents, makes `dist/<name>-<version>.zip` and beside it `<name>-<version>.zenodo.json` with the answers for the upload form, and prints the citation.

## Which place for which dataset?

| Dataset | Zipped | Proposed place | Why |
|---|---|---|---|
| `us-tornado` | 57 MB | DesignSafe | the plan; read by natural hazards engineers |
| `us-thunderstorm-wind` | 95 MB | DesignSafe | the same |
| `tornado-wind-benchmark` | 5 MB | DesignSafe | the same |
| `station-wind`, `compound` | | Zenodo | quick, open to everybody |

One place for each dataset. Two DOIs for the same files confuse those who cite. If DesignSafe is not wanted, all five can go to Zenodo.

**Do not use Zenodo's switch for GitHub.** It would archive the whole repository, and with it the Canadian tornadoes since 2017. They belong to the Northern Tornadoes Project under CC BY-NC 4.0, which does not allow them under an open license. The packages do not contain them.

## On Zenodo, for each dataset

1. Log in at zenodo.org. An ORCID or a GitHub account works.
2. Plus sign, "New upload". At "Do you already have a DOI for this upload?" answer "No" and press "Get a DOI now!". The number is reserved for this draft. If you delete the draft, it is lost.
3. Write this DOI into the documents and make the package again:

   ```bash
   python science/publish.py --doi compound 10.5281/zenodo.NUMBER
   ```

   ```bash
   python science/package.py compound
   ```

4. Upload the zip file. Copy title, description, creators, keywords, version and license from `zenodo.json`. Resource type: Dataset.
5. Read everything once more, then publish. After that no file can be added, changed or taken away.
6. `python pipeline/app.py`, commit and push: the library shows the DOI.

## On DesignSafe, for each dataset

1. Log in, make a project of the type "Other" and upload the unpacked package: the tables as Parquet and CSV, the documents, the examples.
2. Describe it with the texts of `zenodo.json`, and name the related datasets of RELATED.md.
3. In the publication preview go through the stages: what to publish, order of the authors, license, and last the request for the DOI with the publication agreement.
4. Put the DOI into the documents here with `python science/publish.py --doi NAME DOI`, commit and push. The files at DesignSafe do not change any more; their own page shows the DOI.

## Afterward

- A new version: raise `VERSION` in the builder (for example `science/us_wind.py`), add it to CHANGELOG.md, and use "New version" on Zenodo. The DOI for all versions stays the same and leads to the newest one.
- Cite the DOI of the version you used.
