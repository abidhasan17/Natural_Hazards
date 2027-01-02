"""The research package of an event: a valid ZIP with everything in it, whose Python program runs, and the rule that finds cold air from a storm."""
import json
import shutil
import subprocess
import sys
import zipfile

import pandas as pd
import pytest
from conftest import ROOT


@pytest.fixture(scope="module")
def package(tmp_path_factory):
    if not shutil.which("node"):
        pytest.skip("needs Node.js")
    home = tmp_path_factory.mktemp("package")
    said = subprocess.run(["node", str(ROOT / "tests" / "package.mjs"), str(home / "p.zip")], capture_output=True, text=True, check=True).stdout
    with zipfile.ZipFile(home / "p.zip") as z:
        assert z.testzip() is None
        z.extractall(home)
    return home / "test-1", json.loads(said)


def test_files(package):
    home, said = package
    assert {p.name for p in home.iterdir()} == {"README.txt", "event.json", "track.geojson", "airports.csv", "airport_AAA.csv", "balloon.csv", "balloon_values.csv", "sources.txt", "plot_event.py", "plot_event.m"}
    a = pd.read_csv(home / "airports.csv")
    assert set(a["name"]) == {"First, with a comma", "Second"} and a["gust_kt"].isna().any()      # what was not measured stays empty
    assert json.loads((home / "event.json").read_text())["title"] == 'A test, "quoted"'
    assert json.loads((home / "track.geojson").read_text())["features"][0]["geometry"]["coordinates"][0] == [-97.8, 35.2]
    assert "not the wind of the tornado" in (home / "README.txt").read_text()


def test_program_runs(package):
    home, _ = package
    done = subprocess.run([sys.executable, str(home / "plot_event.py")], capture_output=True, text=True, timeout=100, env={"MPLBACKEND": "Agg", "PATH": "/usr/bin:/bin", "HOME": str(home)})
    assert done.returncode == 0, done.stderr[-1500:]
    assert {"airport_AAA.pdf", "airport_BBB.pdf", "balloon.pdf"} <= {p.name for p in home.iterdir()}


def test_cold_air(package):
    _, said = package
    assert said["fall"] == pytest.approx(9, abs=0.1) and -1 <= said["from"] <= 0 and said["gust"] == 45 and said["rise"] == pytest.approx(2, abs=0.1)
    assert said["steady"] is None                                      # no fall before the front
