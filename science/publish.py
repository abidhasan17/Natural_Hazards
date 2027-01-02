"""
Makes the datasets ready to be published, once their authors are known.

    python science/publish.py                                         # reads datasets/authors.json, see datasets/authors.example.json
    python science/publish.py --doi us-tornado 10.5281/zenodo.123     # after publishing: writes the DOI into the documents and the library

The first call puts names, ORCID and license into CITATION.cff and LICENSE.md of every dataset, makes the packages (science/package.py)
and writes beside each of them zenodo.json: the metadata that the upload form asks for. It publishes nothing. docs/PUBLISHING.md has the steps.
"""
import importlib
import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "pipeline")]
HOME, SITE = ROOT / "datasets", "https://abidhasan17.github.io/Natural_Hazards/"
LICENSES = {"ODC-By-1.0": ("Open Data Commons Attribution License (ODC-By 1.0)", "https://opendatacommons.org/licenses/by/1-0/"), "CC-BY-4.0": ("Creative Commons Attribution 4.0 International license (CC BY 4.0)", "https://creativecommons.org/licenses/by/4.0/"), "CC0-1.0": ("Creative Commons Zero, no rights reserved (CC0 1.0)", "https://creativecommons.org/publicdomain/zero/1.0/")}


def orcid_ok(text):
    """The last character of an ORCID is a check digit (ISO 7064, 11-2)."""
    if not re.fullmatch(r"\d{4}-\d{4}-\d{4}-\d{3}[\dX]", text):
        return False
    total = 0
    for c in text.replace("-", "")[:-1]:
        total = (total + int(c)) * 2
    rest = (12 - total % 11) % 11
    return text[-1] == ("X" if rest == 10 else str(rest))


def read(path=HOME / "authors.json"):
    if not path.exists():
        raise SystemExit("datasets/authors.json is missing. Copy datasets/authors.example.json, fill it in and run this again.")
    d, wrong = json.loads(path.read_text(encoding="utf-8")), []
    for a in d["authors"]:
        if not a.get("family") or not a.get("given") or a["family"] == "Family name":
            wrong.append(f"a name is missing: {a}")
        if a.get("orcid") and not orcid_ok(a["orcid"]):
            wrong.append(f"{a['orcid']} is not a valid ORCID")
    if d["license"] not in LICENSES:
        wrong.append(f"license must be one of {', '.join(LICENSES)}")
    if wrong:
        raise SystemExit("\n".join(wrong))
    return d


def field(text, key):
    return re.search(rf'^{key}: "?(.+?)"?$', text, re.M)[1]


def citation(name, d, doi=None, where="Zenodo"):
    """Names, year, title, version, place: how the dataset is to be cited."""
    cff = (HOME / name / "CITATION.cff").read_text(encoding="utf-8")
    who = [f"{a['family']}, {' '.join(g[0] + '.' for g in re.split(r'[ -]', a['given']) if g)}" for a in d["authors"]]
    return f"{who[0] if len(who) == 1 else ', '.join(who[:-1]) + ' and ' + who[-1]}, {field(cff, 'date-released')[:4]}: {field(cff, 'title')}. Version {field(cff, 'version')}. {where}" + (f", https://doi.org/{doi}." if doi else ".")


def prepare(name, d):
    """Documents of one dataset with names and license. Gives the metadata for the upload."""
    home, (words, link) = HOME / name, LICENSES[d["license"]]
    cff = (home / "CITATION.cff").read_text(encoding="utf-8")
    people = "".join(f'  - family-names: "{a["family"]}"\n    given-names: "{a["given"]}"\n' + (f'    affiliation: "{a["affiliation"]}"\n' if a.get("affiliation") else "") + (f'    orcid: "https://orcid.org/{a["orcid"]}"\n' if a.get("orcid") else "") for a in d["authors"])
    cff = re.sub(r"^authors:\n(?:  .*\n)+", lambda _: "authors:\n" + people, cff, flags=re.M)
    cff = re.sub(r"^license: .*\n", "", cff, flags=re.M).rstrip("\n") + f"\nlicense: {d['license']}\n"
    (home / "CITATION.cff").write_text(cff, encoding="utf-8")
    text = (home / "LICENSE.md").read_text(encoding="utf-8")
    text = re.sub(r"(\*\*What was added here\*\* \([^)]*\)): .*", lambda m: f"{m[1]}: [{words}]({link}) for data and documents, MIT license for the code in `code/`.", text)
    (home / "LICENSE.md").write_text(text, encoding="utf-8")
    readme = (home / "README.md").read_text(encoding="utf-8")
    lead = re.search(r"\n\n((?!Version|#|\|)[^\n]{80,})\n", readme)[1]
    return {"metadata": {"title": field(cff, "title"), "upload_type": "dataset", "version": field(cff, "version"), "publication_date": date.today().isoformat(), "description": f"<p>{re.sub(r'[*`]', '', lead)}</p><p>How it was made, tested and limited: README.md, METHODOLOGY.md and VALIDATION.md in the package. Website: {SITE}</p>",
                         "creators": [{"name": f"{a['family']}, {a['given']}", **({"affiliation": a["affiliation"]} if a.get("affiliation") else {}), **({"orcid": a["orcid"]} if a.get("orcid") else {})} for a in d["authors"]],
                         "access_right": "open", "license": d["license"].lower(), "keywords": [k.strip() for k in re.search(r"^keywords: \[(.*)\]", cff, re.M)[1].split(",")], "language": "eng",
                         "related_identifiers": [{"identifier": f"{SITE}datasets/{name}/README.md", "relation": "isDocumentedBy", "resource_type": "publication-other"}, {"identifier": "https://github.com/abidhasan17/Natural_Hazards", "relation": "isSupplementTo", "resource_type": "software"}]}}


def published(name, doi):
    """After publishing: the DOI goes into the list of DOIs, the citation file and the read me."""
    if not re.fullmatch(r"10\.\d{4,9}/\S+", doi):
        raise SystemExit(f"{doi} is not a DOI")
    path = HOME / "dois.json"
    known = json.loads(path.read_text()) if path.exists() else {}
    path.write_text(json.dumps({**known, name: doi}, indent=1) + "\n")
    home = HOME / name
    cff = re.sub(r"^doi: .*\n", "", (home / "CITATION.cff").read_text(encoding="utf-8"), flags=re.M)
    cff = re.sub(r'^message: .*$', 'message: "Please cite this dataset with its DOI, and name its sources."', cff, flags=re.M).rstrip("\n") + f"\ndoi: {doi}\n"
    (home / "CITATION.cff").write_text(cff, encoding="utf-8")
    text = (home / "README.md").read_text(encoding="utf-8")
    text = re.sub(r"\*\*Not published yet and without a DOI\.\*\*(?: What is still open stands at the end\.)?", f"**Published: [doi:{doi}](https://doi.org/{doi}).**", text)
    (home / "README.md").write_text(text, encoding="utf-8")
    from science import tables
    c = json.loads((HOME / "catalog.json").read_text(encoding="utf-8"))
    c["databases"] = tables.databases()
    (HOME / "catalog.json").write_text(json.dumps(c, ensure_ascii=False, indent=1, allow_nan=False), encoding="utf-8")
    print(f"{name}: {doi} written. Now run python pipeline/app.py and push.")


def main():
    if "--doi" in sys.argv:
        return published(*sys.argv[sys.argv.index("--doi") + 1:][:2])
    d = read()
    for name in d["datasets"]:
        made = prepare(name, d)
        importlib.import_module("science.package").main(name)
        out = ROOT / "dist" / f"{name}-{made['metadata']['version']}.zenodo.json"
        out.write_text(json.dumps(made, indent=1, ensure_ascii=False), encoding="utf-8")
        print("  cite as:", citation(name, d))


if __name__ == "__main__":
    main()
