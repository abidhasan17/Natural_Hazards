"""Buoyancy, cloud base, shear and helicity as the page computes them, against MetPy, for 16 balloon soundings of 1966 to 2021."""
import json
import shutil
import subprocess

import pytest
from conftest import ROOT

GIVEN = json.loads((ROOT / "tests" / "soundings.json").read_text())["soundings"]


@pytest.fixture(scope="module")
def page():
    if not shutil.which("node"):
        pytest.skip("needs Node.js")
    return json.loads(subprocess.run(["node", str(ROOT / "tests" / "thermo.mjs")], capture_output=True, text=True, check=True).stdout)


@pytest.mark.parametrize("k", range(len(GIVEN)), ids=[f"{s['station']}-{s['time'][:10]}" for s in GIVEN])
def test_like_metpy(page, k):
    m, h = GIVEN[k]["metpy"], page[k]
    assert h["lcl"] == pytest.approx(m["lcl"], abs=0.6)                # hPa and degrees
    for name in ("surface", "mixed", "unstable"):                      # MetPy with levels every 5 hPa, because it integrates from level to level
        net = m[f"{name}_fine"][0]                                     # MetPy takes cool layers inside the warm one off; here only the warm parts are added, so some come out up to a tenth higher
        assert 0.98 * net - 10 <= h[name][0] <= 1.11 * net + 10, name
    assert h["surface"][1] == pytest.approx(m["surface_fine"][1], rel=0.03, abs=6)
    if m["shear6"] is None:
        assert h.get("shear6") is None and h["right"] is None
        return
    for name in ("shear1", "shear6", "srh1", "srh3"):
        assert h[name] == pytest.approx(m[name], rel=0.005, abs=0.3), name
    # MetPy weighs the mean wind by pressure, here each meter counts alike as in Bunkers and others (2000), so the storm moves up to 2 m/s differently
    assert h["right"] == pytest.approx(m["right"], abs=2)
