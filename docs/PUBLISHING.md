# Publishing the datasets with a DOI

Everything is prepared except what only the authors can do: say who they are, choose the license, log in, and press "Publish". That last step cannot be undone. A published version stays for good; a correction becomes a new version with a DOI of its own.

These steps were written without access to the two sites, so names of buttons can differ.

## Before

1. **Who and under which license?** Copy `datasets/authors.example.json` to `datasets/authors.json` and fill it in. Proposed is CC BY 4.0: free for everybody who names you.
2. **Look at what is open.** Each README ends with a list. For the tornado database: judge the 200 joins in `review/joins_to_judge.csv`. For all: the search for similar datasets in RELATED.md.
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
2. Start a new upload. Ask for a DOI now ("Get a DOI now"), before anything is published.
3. Write this DOI into the documents and make the package again:

   ```bash
   python science/publish.py --doi compound 10.5281/zenodo.NUMBER
   ```

   ```bash
   python science/package.py compound
   ```

4. Upload the zip file. Copy title, description, creators, keywords, version and license from `zenodo.json`. Resource type: Dataset.
5. Read everything once more, then publish.
6. `python pipeline/app.py`, commit and push: the library shows the DOI.

## Afterward

- A new version: raise `VERSION` in the builder (for example `science/us_wind.py`), add it to CHANGELOG.md, and use "New version" on Zenodo. The DOI for all versions stays the same and leads to the newest one.
- Cite the DOI of the version you used.
