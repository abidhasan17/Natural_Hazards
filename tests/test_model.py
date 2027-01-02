"""Fields of the weather model HRRR, read by the browser's own code, against what ecCodes (ECMWF) reads in the same files."""
import json
import re
import shutil
import subprocess

import pytest
from conftest import ROOT

pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
WANT = json.loads((ROOT / "tests" / "data" / "hrrr.json").read_text())["files"]


@pytest.fixture(scope="module")
def page():
    return json.loads(subprocess.run(["node", str(ROOT / "tests" / "model.mjs")], capture_output=True, text=True, check=True).stdout)


@pytest.mark.parametrize("name", WANT)
def test_same_as_eccodes(page, name):
    got, want = page["files"][name], WANT[name]
    assert (got["nx"], got["ny"], got["gone"]) == (want["nx"], want["ny"], want["missing"])
    assert got["sum"] == pytest.approx(want["sum"], rel=1e-7)           # the page keeps 32 bits, ecCodes 64
    for (value, dlat, dlon, di, dj), (_, _, _, expected) in zip(got["cells"], want["cells"]):
        assert value == expected                                                          # not a digit off
        assert abs(dlat) < 2e-5 and abs(dlon) < 2e-5 and abs(di) < 1e-3 and abs(dj) < 1e-3
    assert got["turned"][0] == pytest.approx(0, abs=1e-9) and got["turned"][1] == pytest.approx(10 * 0.6225146366, abs=1e-6)      # sine of 38.5 degrees


def test_index(page):
    first, last, cape, gust, size, url = page["index"]
    assert first == [0, 412999] and last == [900000, None] and cape and not gust
    assert size == 412999 + 341999 + 144999                                                # the last one has no end in the index
    assert url.endswith("hrrr.20200807/conus/hrrr.t06z.wrfsfcf00.grib2")


def test_window_and_surroundings(page):
    near, half, cut = page["near"], page["half"], page["cut"]
    assert near["here"] == near["middle"] == 80 and (near["least"], near["top"]) == (70, 90) and near["n"] == 317            # cells within ten cells of one
    assert half["least"] == 81 and half["here"] == 80 and half["n"] == (317 - 21) / 2
    assert (cut["nx"], cut["ny"], cut["mid"]) == (30, 20, 80) and cut["at"] == pytest.approx([15.5, 10.5], abs=1e-6) and cut["back"] == pytest.approx(cut["place"], abs=1e-6)
    assert cut["outside"] == 30 * 20 - (30 - 13) * (20 - 8)                                # the window hangs over the edge of the grid


def test_map(page):
    for svg in page["charts"]:
        assert svg.startswith("<svg") and "NaN" not in svg and "undefined" not in svg and "KXYZ" in svg and "30 km" in svg
    shades = [re.findall(r'fill="(#[0-9a-f]{6})"', s) for s in page["charts"]]
    light = lambda h: sum(w * int(h[i:i + 2], 16) for w, i in ((0.2126, 1), (0.7152, 3), (0.0722, 5)))
    for s, up in zip(shades, (True, False)):
        row = [light(h) for h in list(dict.fromkeys(s))[:5]]
        assert row == sorted(row, reverse=not up)                                         # more is lighter on the dark page and darker on paper
