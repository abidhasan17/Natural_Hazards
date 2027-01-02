"""Names, license and DOI go into the documents without touching anything else. Tried on copies, with made-up people."""
import importlib
import json
import re
import shutil

import pytest
from conftest import ROOT

from science import publish as P
from science.package import BUILDER

PEOPLE = {"authors": [{"family": "Example", "given": "Ada Maria", "affiliation": "Test University", "orcid": "0000-0002-1825-0097"}, {"family": "Muster", "given": "Jan-Erik"}], "license": "CC-BY-4.0", "datasets": ["us-tornado"]}
NAMES = ["us-tornado", "us-thunderstorm-wind", "tornado-wind-benchmark", "station-wind", "compound"]


@pytest.fixture
def home(tmp_path, monkeypatch):
    for n in NAMES:
        (tmp_path / n).mkdir()
        for f in ("CITATION.cff", "LICENSE.md", "README.md"):
            shutil.copy(ROOT / "datasets" / n / f, tmp_path / n / f)
    monkeypatch.setattr(P, "HOME", tmp_path)
    return tmp_path


def test_orcid():
    assert P.orcid_ok("0000-0002-1825-0097") and P.orcid_ok("0000-0002-1694-233X")          # the examples of orcid.org
    assert not P.orcid_ok("0000-0002-1825-0098") and not P.orcid_ok("0000-0000-0000-0000") and not P.orcid_ok("0000-0002-1825-009")


def test_placeholders_are_refused(tmp_path):
    with pytest.raises(SystemExit) as e:
        P.read(ROOT / "datasets" / "authors.example.json")
    assert "a name is missing" in str(e.value) and "not a valid ORCID" in str(e.value)
    with pytest.raises(SystemExit):
        P.read(tmp_path / "nothing.json")


@pytest.mark.parametrize("name", NAMES)
def test_names_and_license(home, name):
    before = (home / name / "CITATION.cff").read_text()
    made = P.prepare(name, PEOPLE)["metadata"]
    cff, text = (home / name / "CITATION.cff").read_text(), (home / name / "LICENSE.md").read_text()
    assert 'family-names: "Example"' in cff and 'orcid: "https://orcid.org/0000-0002-1825-0097"' in cff and "Natural Hazards Record\"" not in cff and cff.count("license: CC-BY-4.0") == 1
    keep = lambda t: re.sub(r"authors:\n(?:  .*\n)+|license: .*\n", "", t).strip()
    assert keep(before) == keep(cff)
    assert "creativecommons.org/licenses/by/4.0/" in text and "have to choose" not in text and "no license is granted" not in text and "**The sources are free.**" in text
    assert made["creators"] == [{"name": "Example, Ada Maria", "affiliation": "Test University", "orcid": "0000-0002-1825-0097"}, {"name": "Muster, Jan-Erik"}]
    assert made["license"] == "cc-by-4.0" and made["upload_type"] == "dataset" and len(made["keywords"]) >= 5 and len(made["description"]) > 200
    assert P.prepare(name, PEOPLE)["metadata"] == made and (home / name / "CITATION.cff").read_text() == cff               # a second time changes nothing
    assert P.citation(name, PEOPLE).startswith("Example, A. M. and Muster, J. E., 2027: ") and P.citation(name, PEOPLE, "10.5281/zenodo.1").endswith("Zenodo, https://doi.org/10.5281/zenodo.1.")


def test_the_other_license(home):
    """Open Data Commons Attribution, the usual one at DesignSafe."""
    made = P.prepare("us-tornado", {**PEOPLE, "license": "ODC-By-1.0"})["metadata"]
    text = (home / "us-tornado" / "LICENSE.md").read_text()
    assert made["license"] == "odc-by-1.0" and "opendatacommons.org/licenses/by/1-0/" in text and "creativecommons.org" not in text
    assert "license: ODC-By-1.0" in (home / "us-tornado" / "CITATION.cff").read_text()


def test_doi(home, monkeypatch):
    (home / "catalog.json").write_text(json.dumps({"databases": []}))
    from science import tables
    monkeypatch.setattr(tables, "databases", list)
    P.published("us-tornado", "10.5281/zenodo.1234567")
    assert json.loads((home / "dois.json").read_text()) == {"us-tornado": "10.5281/zenodo.1234567"}
    text = (home / "us-tornado" / "README.md").read_text()
    assert "**Published: [doi:10.5281/zenodo.1234567](https://doi.org/10.5281/zenodo.1234567).**" in text and "Not published yet" not in text
    with pytest.raises(SystemExit):
        P.published("us-tornado", "zenodo 12")


@pytest.mark.parametrize("name", NAMES)
def test_one_version(name):
    """The program, the read me, the citation, the list of versions and the catalog of the library name the same version."""
    version, home = importlib.import_module(f"science.{BUILDER[name]}").VERSION, ROOT / "datasets" / name
    assert re.search(r"^version: (\S+)", (home / "CITATION.cff").read_text(encoding="utf-8"), re.M)[1].strip('"') == version
    assert f"Version {version}" in (home / "README.md").read_text(encoding="utf-8")
    assert re.search(r"^## (\S+?),", (home / "CHANGELOG.md").read_text(encoding="utf-8"), re.M)[1] == version
    assert next(d for d in json.loads((ROOT / "datasets" / "catalog.json").read_text(encoding="utf-8"))["databases"] if d["id"] == name)["version"] == version
