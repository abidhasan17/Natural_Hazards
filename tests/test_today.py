"""What the page of a tornado needs for the buildings of today: reading map tiles, and places beside a track. And losses in the prices of 2024."""
import json
import math
import shutil
import struct
import subprocess

import pandas as pd
import pytest
from conftest import ROOT


def varint(v):
    out = []
    while True:
        out.append(v & 127 | (128 if v > 127 else 0))
        v >>= 7
        if not v:
            return out


def field(n, data):
    return varint(n << 3 | 2) + varint(len(data)) + list(data)


def zigzag(v):
    return varint(v * 2 if v >= 0 else -v * 2 - 1)


def polygon(points):
    """Commands of a vector tile: move, lines, close."""
    out, x, y = [], 0, 0
    for k, (a, b) in enumerate(points):
        out += varint(1 << 3 | 1) if k == 0 else varint((len(points) - 1) << 3 | 2) if k == 1 else []
        out += zigzag(a - x) + zigzag(b - y)
        x, y = a, b
    return out + varint(1 << 3 | 7)


@pytest.fixture(scope="module")
def page():
    if not shutil.which("node"):
        pytest.skip("needs Node.js")
    ring = [(0, 0), (2048, 0), (2048, 1024), (-64, 1024)]
    feature = field(2, varint(0) + varint(0) + varint(1) + varint(1)) + varint(3 << 3) + varint(3) + field(4, polygon(ring))
    line = field(2, []) + varint(3 << 3) + varint(2) + field(4, polygon(ring)[:-1])
    def layer(name, features):
        return field(3, varint(15 << 3) + varint(2) + field(1, name.encode()) + [b for f in features for b in field(2, f)] + field(3, b"class") + field(3, b"height") + field(4, field(1, b"house")) + field(4, varint(3 << 3 | 1) + list(struct.pack("<d", 6.5))) + varint(5 << 3) + varint(4096))
    asked = {
        "tiles": [[0, 0, 0], [1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0], [2, 0, 0], [12, 3423, 1763]],
        # three entries: tiles 5 and 6 to 8 that follow each other in the file, and a pointer to another directory at 90
        "directory": varint(3) + varint(5) + varint(1) + varint(300) + varint(1) + varint(3) + varint(0) + varint(40) + varint(20) + varint(77) + varint(11) + varint(0) + varint(91),
        "tile": layer("building_part", [feature]) + layer("building", [feature, line]),
        "places": [[35.325, -97.495], [-33.9, 151.2], [0, 0]],
        # a track to the east, then to the north, with a sharp bend at 35 N, 97 W
        "path": [[35.0, -97.1], [35.0, -97.0], [35.1, -97.0]],
        "spots": [[35.002, -97.05], [34.998, -97.05], [34.997, -96.997], [35.0, -97.2], [35.2, -97.0], [35.05, -97.002]],
        # a square block, one with a hole in its eastern half, one without people
        "blocks": [{"people": 100, "homes": 40, "rings": [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]]}, {"people": 60, "homes": 10, "rings": [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], [[0.5, 0], [1, 0], [1, 1], [0.5, 1], [0.5, 0]]]}, {"people": 0, "homes": 0, "rings": [[[0, 0], [1, 0], [1, 1], [0, 0]]]}],
        "losses": [[1e6, 1974], [1e6, 2024], [1e6, 1912], [2e9, 2013]]}
    return json.loads(subprocess.run(["node", str(ROOT / "tests" / "today.mjs")], input=json.dumps(asked), capture_output=True, text=True, check=True).stdout), asked


def test_tiles(page):
    got, asked = page
    assert got["ids"] == [0, 1, 2, 3, 4, 5, 19078479]                     # the order and the last number are those of the PMTiles specification
    assert got["directory"] == {"id": [5, 6, 306], "run": [1, 3, 0], "len": [40, 20, 77], "at": [10, 50, 90]}
    for a, b in zip(asked["places"], got["places"]):
        assert a == pytest.approx(b, abs=1e-9)


def test_shapes(page):
    (s,), _ = page[0]["shapes"], None                                   # the other layer and the line are left out
    assert s["tags"] == {"class": "house", "height": 6.5}
    assert s["rings"] == [[[0, 0], [0.5, 0], [0.5, 0.25], [-1 / 64, 0.25]]]


def test_beside(page):
    left, right, corner, before, after, second = page[0]["beside"]
    assert left["left"] == pytest.approx(222.4, abs=0.5) and right["left"] == pytest.approx(-222.4, abs=0.5)
    far = math.hypot(0.003 * 111195, 0.003 * 111195 * math.cos(math.radians(35)))
    assert abs(corner["left"]) == pytest.approx(far, abs=1)              # outside of a bend the whole distance counts
    assert before is None and after is None                             # beyond the ends nothing is beside the track
    assert second["left"] == pytest.approx(0.002 * 111195 * math.cos(math.radians(35.05)), abs=0.5)


def test_people_by_area(page):
    """Half of a block holds half of its people, and a hole holds none."""
    west, middle, all_ = page[0]["census"]
    assert west == {"people": pytest.approx(50 + 60), "homes": pytest.approx(20 + 10)}
    assert middle == {"people": pytest.approx(50 + 30), "homes": pytest.approx(20 + 5)}
    assert all_ == {"people": pytest.approx(160), "homes": pytest.approx(50)}


def test_prices(page):
    cpi = pd.read_csv(ROOT / "science" / "cpi.csv").set_index("year")["cpi_u"]
    a, b, c, d = page[0]["prices"]
    assert a == pytest.approx(1e6 * 313.689 / cpi[1974], rel=1e-5) and b == pytest.approx(1e6) and c is None and d == pytest.approx(2693106453, rel=1e-5)


@pytest.mark.parametrize("name", ["us-tornado", "us-floods", "earthquakes"])
def test_tables_have_both_amounts(name):
    t = pd.read_parquet(ROOT / "datasets" / "tables" / f"{name}.parquet")
    cpi = pd.read_csv(ROOT / "science" / "cpi.csv").set_index("year")["cpi_u"]
    when = t["time_local" if "time_local" in t else "time_utc"].dt.year
    k = t["damage_usd"].gt(0) & when.ge(1913)
    assert k.sum() > 300
    want = t.loc[k, "damage_usd"].astype(float) * cpi[2024] / when[k].map(cpi)
    assert (t.loc[k, "damage_usd2024"].astype(float) - want).abs().max() <= 1
    assert t.loc[t["damage_usd"].isna(), "damage_usd2024"].isna().all()


def test_no_second_amount_for_eruptions_of_years():
    """Kilauea erupted from 1983 to 2018. Nobody wrote down in which year its loss came."""
    t = pd.read_parquet(ROOT / "datasets" / "tables" / "eruptions.parquet")
    q = t[t["volcano"].eq("Kilauea") & t["damage_usd"].gt(0).fillna(False)]
    q = q.set_index(q["time_utc"].dt.year)
    assert pd.isna(q.loc[1983, "damage_usd2024"]) and q.loc[1975, "damage_usd2024"] > q.loc[1975, "damage_usd"]
