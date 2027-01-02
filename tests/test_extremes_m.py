"""The MATLAB program for extreme gusts, run in GNU Octave, against its twin in Python. Skipped where there is no Octave."""
import json
import shutil
import subprocess

import numpy as np
import pytest
from conftest import ROOT
from test_extremes import ASKED, record, same                       # noqa: F401

import extremes as X

ROUNDS = 60


@pytest.fixture(scope="module")
def octave(tmp_path_factory):
    if not shutil.which("octave-cli"):
        pytest.skip("needs GNU Octave")
    code = (ROOT / "science" / "extremes.m").read_text()
    parts = ["1;", "warning('off', 'all');", code[code.index("function [parts, years, best] = choose"):code.index("%% ---- words and figure")], "out = {};"]
    for q in ASKED:
        full = {"adjusted": True, "doubtful": False, "threshold": 0, **q}
        parts.append("st = jsondecode(fileread('%s')); q = jsondecode('%s'); [parts, years, best] = choose(st, q); r = analyse(parts, years, [10 50 100], %d, 1);" % (ROOT / "data" / "stations" / f"{q['station']}.json", json.dumps(full), ROUNDS))
        parts.append("out{end+1} = struct('years', years, 'best', best(:, 2), 'sizes', cellfun(@(p) numel(p.values), parts), 'level', r.level, 'low', r.low, 'high', r.high, 'a2', r.a2, 'p', r.p);")
    path = tmp_path_factory.mktemp("octave") / "run.m"
    path.write_text("\n".join([*parts, "disp(jsonencode(out))"]))
    done = subprocess.run(["octave-cli", "--norc", "-q", str(path)], capture_output=True, text=True, timeout=110)
    assert done.returncode == 0, done.stderr[-1500:]
    return json.loads(done.stdout)


@pytest.mark.parametrize("k", range(len(ASKED)), ids=[f"{q['station']}-{q['method']}-{q['distribution']}" for q in ASKED])
def test_matlab_and_python_agree(octave, record, k):                # noqa: F811
    parts, years, chosen = X.choose(*record, ASKED[k])
    r, m = X.analyse(parts, years, [10, 50, 100], rounds=ROUNDS), octave[k]
    assert m["years"] == years and np.ravel(m["sizes"]).tolist() == [len(p["values"]) for p in parts]
    assert same(m["best"], chosen.groupby("year")["v"].max())
    for mine, its in (("v", "level"), ("lo", "low"), ("hi", "high")):
        assert same([q[mine] for q in r["levels"]], m[its], 1e-8), its
    assert same([q["a2"] for q in r["fit"]], np.ravel(m["a2"]), 1e-7) and same([q["p"] for q in r["fit"]], np.ravel(m["p"]))
