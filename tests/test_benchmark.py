"""The benchmark for tornado wind models: tables that fit together, no circle between what a model gets and what tests it, and scores with known answers."""
import json
import shutil
import subprocess

import numpy as np
import pandas as pd
import pytest
from conftest import ROOT

import benchmark_score as S
from science import wind_benchmark as B

HOME = ROOT / "datasets" / "tornado-wind-benchmark"


@pytest.fixture(scope="module")
def data():
    return S.load(HOME / "data")


def test_tables_fit_together(data):
    T = data["tornadoes"].set_index("tornado_id")
    assert T.index.is_unique and T["split"].isin(["test", "development"]).all() and 0.4 < T["split"].eq("test").mean() < 0.6
    for n in ("stations", "directions", "damage"):
        assert data[n]["tornado_id"].isin(T.index).all()
        counted = data[n][data[n]["use"].eq("score")].groupby("tornado_id").size().reindex(T.index, fill_value=0)
        assert counted.eq(T[n]).all(), n
    assert data["damage"]["point_id"].is_unique and data["directions"]["point_id"].is_unique


def test_no_circle(data):
    """A place that set the rating or the width of its tornado is never scored."""
    g = data["damage"].merge(data["tornadoes"][["tornado_id", "rating"]], on="tornado_id")
    k = g[g["use"].eq("score")]
    assert (k["class"].isna() | (k["class"] < k["rating"].astype(float)) | k["rating"].isna()).all()
    edge = g.groupby("tornado_id")["left_m"].transform(lambda v: v.abs().max())
    assert (k["left_m"].abs() < edge[k.index] + 0.11).all()
    assert (g["lower_mph"] < g["expected_mph"]).all() and (g["expected_mph"] < g["upper_mph"]).all()


def test_lean_is_counted_from_the_motion(data):
    d = data["directions"]
    want = (d["heading_deg"] - d["toward_deg"] + 180) % 360 - 180
    assert np.allclose((d["lean_deg"] - want + 180) % 360 - 180, 0, atol=0.11)
    right = d[d["use"].eq("score") & d["left_m"].lt(-50)]["lean_deg"]
    assert np.cos(np.radians(right)).mean() > 0.5                       # right of the track things fall with the motion


def test_beside():
    """A track to the east and then north, bend at the origin."""
    import shapely
    s, left, beyond, heading = B.beside(shapely.LineString([(-5, 0), (0, 0), (0, 5)]), np.array([-2.0, 1.0, -7.0, -1.0]), np.array([1.0, 3.0, 0.5, 2.0]))
    assert s[0] == pytest.approx(3) and left[0] == pytest.approx(1) and heading[0] == pytest.approx(90)
    assert s[1] == pytest.approx(8) and left[1] == pytest.approx(-1) and heading[1] == pytest.approx(0)
    assert beyond.tolist() == [False, False, True, False] and abs(left[3]) == pytest.approx(1)


def made_up(model, n=6, trees=8):
    """A benchmark whose trees fell exactly as the model says."""
    T = pd.DataFrame({"tornado_id": [f"UST-{i:06d}" for i in range(n)], "split": "test", "track_kind": "surveyed", "width_m": 300.0, "forward_ms": 12.0, "rating": [0, 1, 2, 3, 4, 5], "gust_ms": [33.0, 44, 55, 67, 82, 94]})
    rows = []
    for t in T.itertuples():
        y = np.linspace(-140, 140, trees)
        a, b, _ = S.passing(model(S.known(t))[0], y, 3000)
        k = np.hypot(a, b).argmax(0), np.arange(trees)
        rows.append(pd.DataFrame({"tornado_id": t.tornado_id, "left_m": y, "lean_deg": np.degrees(np.arctan2(b[k], a[k])), "use": "score"}))
    none = pd.DataFrame({"tornado_id": [], "use": []})
    place = pd.DataFrame([{"tornado_id": "UST-000002", "station": "XYZ", "closest_utc": pd.Timestamp("2020-01-01"), "left_m": 0.0, "half_width_m": 150.0, "distance_error_m": 100, "gust_ms": 30.0, "pressure_dip_hpa": 1.0, "use": "score"}])
    return {"tornadoes": T, "directions": pd.concat(rows, ignore_index=True), "damage": none, "stations": place}


def test_known_answers():
    model = S.vortex()
    r = S.score(model, made_up(model))
    assert r["directions"]["mean_cosine"] == [1, 1, 1] and r["directions"]["share_within_45_deg"][0] == 1
    (where, measured, mine, low, high), = r["stations"]["single"]
    assert mine == pytest.approx(55, rel=0.01) and low < mine and r["stations"]["mean_difference_ms"][0] == pytest.approx(25, abs=0.6)      # the strongest gust is the given one
    back = lambda t: (lambda x, y: (-np.ones(np.broadcast_shapes(np.shape(x), np.shape(y))), np.zeros(np.broadcast_shapes(np.shape(x), np.shape(y)))), None)
    ahead = made_up(S.straight)
    assert S.score(back, ahead)["directions"]["mean_cosine"][0] == -1
    n, (d, lo, hi) = S.better(S.score(S.straight, ahead), S.score(back, ahead))
    assert n == 6 and d == lo == hi == 2


def test_width_of_the_model():
    """65 mph are reached over the given width, no more and no less."""
    t = {"gust_ms": 60.0, "width_m": 400.0, "forward_ms": 14.0, "rating": 2}
    y = np.linspace(-600, 600, 2401)
    a, b, _ = S.passing(S.vortex()(t)[0], y, 4000)
    wide = np.hypot(a, b).max(0) >= 65 * S.MPH
    assert y[wide].max() - y[wide].min() == pytest.approx(400, abs=4)


def test_first_results_can_be_made_again(data):
    kept = json.loads((HOME / "baseline.json").read_text())["scores"]["website, modified Rankine"]["test"]
    now = json.loads(json.dumps(S.score(S.MODELS["website, modified Rankine"], data)))
    now["directions"].pop("single")
    assert now == kept


def test_matlab_twin(data, tmp_path):
    if not shutil.which("octave-cli") and not shutil.which("octave"):
        pytest.skip("needs GNU Octave")
    T = data["tornadoes"]
    T = T[T["split"].eq("test") & T["gust_ms"].notna() & T["directions"].ge(5)].reset_index(drop=True).head(60)
    D = data["directions"][data["directions"]["use"].eq("score")].merge(pd.DataFrame({"tornado_id": T["tornado_id"], "at": T.index + 1}), on="tornado_id")
    np.savetxt(tmp_path / "t.csv", T[["gust_ms", "width_m", "forward_ms", "rating"]].astype(float).to_numpy(), delimiter=",")
    np.savetxt(tmp_path / "d.csv", D[["at", "left_m", "lean_deg"]].astype(float).to_numpy(), delimiter=",")
    (tmp_path / "run.m").write_text(f"""addpath('{ROOT / "science"}');
t = dlmread('{tmp_path}/t.csv'); d = dlmread('{tmp_path}/d.csv');
known = struct('gust_ms', t(:, 1), 'width_m', t(:, 2), 'forward_ms', t(:, 3), 'rating', t(:, 4)); tree = struct('tornado', d(:, 1), 'left_m', d(:, 2), 'lean_deg', d(:, 3));
plain = @(t) @(x, y) deal(t.gust_ms * exp(-(x / t.width_m) .^ 2), 0.1 * y / t.width_m);
[s, each] = benchmark_directions(plain, known, tree); printf('%.12g ', s, each); printf('\\n');
""")
    out = subprocess.run([shutil.which("octave-cli") or "octave", "--no-gui", "-q", str(tmp_path / "run.m")], capture_output=True, text=True, check=True, timeout=200).stdout.split()
    plain = lambda t: (lambda x, y: (t["gust_ms"] * np.exp(-(x / t["width_m"]) ** 2) * np.ones_like(y), 0.1 * y / t["width_m"] * np.ones_like(x)), None)
    r = S.score(plain, {**data, "tornadoes": T})["directions"]
    v = np.array(out, float)
    assert np.allclose(v[:3], r["mean_cosine"], atol=6e-4) and np.allclose(v[3:], [c for _, _, c in r["single"]], atol=1e-4)
