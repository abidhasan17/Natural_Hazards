"""The computing part of the MATLAB program, run in GNU Octave, against the twin in Python. Skipped where there is no Octave."""
import json
import shutil
import subprocess

import numpy as np
import pandas as pd
import pytest
from conftest import ROOT

from science import workbench as W

CATALOG = json.loads((ROOT / "datasets" / "catalog.json").read_text())
ASKED = [
    ({"data": "us-tornado", "from": 1995, "to": 2025, "where": [{"column": "rating", "min": 1}]}, [{"kind": "years"}, {"kind": "months"}, {"kind": "hours"}, {"kind": "hours", "clock": "sun"}, {"kind": "years", "measure": {"column": "deaths", "how": "sum"}}, {"kind": "histogram", "column": "length_mi", "log": True, "edges": [0.01, 0.1, 1, 10, 100, 1000]}, {"kind": "joint", "x": "rating", "column": "length_mi", "log": True, "edges": [0, 1, 2, 3, 4, 5, None]}, {"kind": "map", "smooth": 1.5}]),
    ({"data": "us-tornado", "from": "2011-04-20", "to": "2013-06-15", "place": {"circle": [35.2, -97.4, 250]}, "without": ["P3", "D1"], "where": [{"column": "wind_mph", "min": 65}, {"column": "width_kind", "in": ["greatest"]}]}, [{"kind": "years"}, {"kind": "histogram", "column": "wind_mph", "unit": "m/s", "edges": [20, 40, 60, 80, 120]}]),
    ({"data": "us-tornado", "from": 2000, "to": 2026, "months": [4, 5], "place": {"polygon": [[33, -103], [33, -94.5], [37, -94.5], [37, -103]]}}, [{"kind": "years"}, {"kind": "months"}]),
    ({"data": "tropical-cyclones", "from": 1980, "to": 2025, "place": {"in": ["South Indian", "South Pacific"]}}, [{"kind": "years"}, {"kind": "months"}, {"kind": "histogram", "column": "max_wind_kt", "unit": "mph", "edges": [0, 50, 100, 150, 250]}]),
    ({"data": "canada-tornadoes", "from": 1980, "to": 2025, "where": [{"column": "rating", "min": 1}]}, [{"kind": "years"}]),
]


def octave(tmp_path):
    """Hands the tables over as plain text and reads the answers back."""
    code = (ROOT / "science" / "workbench.m").read_text()
    parts = ["1;"]                                                     # a script file that defines functions, then uses them
    parts.append(code[code.index("%% ---- data and selection"):code.index("%% ---- figure")].replace("isfolder", "exist").replace("double(d.", "double(d."))
    parts.append("warning('off', 'all');\ncatalog = jsondecode(fileread('%s'));\nout = {};" % (ROOT / "datasets" / "catalog.json"))
    for n, (q, views) in enumerate(ASKED):
        info = next(t for t in CATALOG["tables"] if t["id"] == q["data"])
        d = pd.read_parquet(ROOT / info["file"])
        parts.append("d = struct();")
        for c in info["columns"]:
            name = c["name"]
            path = tmp_path / f"{n}_{name}.txt"
            if c["kind"] == "text":
                if name not in (info["place"], "flags", "time_precision", "width_kind"):
                    continue
                path.write_text("\n".join(d[name]))
                parts.append(f"d.{name} = strsplit(fileread('{path}'), \"\\n\", 'CollapseDelimiters', false)';")
            else:
                v = (d[name] - pd.Timestamp("1970-01-01")).dt.total_seconds() / 86400 + 719529 if c["kind"] == "time" else d[name].astype("float64")
                np.savetxt(path, v, fmt="%.17g")
                parts.append(f"d.{name} = load('{path}');")
        parts.append("for t = as_cells(catalog.tables)', if strcmp(t{1}.id, '%s'), info = t{1}; end, end" % q["data"])
        parts.append("q = jsondecode('%s'); rows = select_rows(d, info, q);" % json.dumps(q))
        for v in views:
            parts.append("r = answer(d, info, q, rows, jsondecode('%s'), ''); for f = {'sorted', 'x', 'y'}, if isfield(r, f{1}), r = rmfield(r, f{1}); end, end, out{end+1} = r;" % json.dumps(v))
    parts.append("disp(jsonencode(out))")
    path = tmp_path / "run.m"
    path.write_text("\n".join(parts))
    done = subprocess.run(["octave-cli", "--norc", "-q", str(path)], capture_output=True, text=True, timeout=110)
    assert done.returncode == 0, done.stderr[-1500:]
    return json.loads(done.stdout)


def same(a, b, rel=1e-9):
    a, b = (np.array([np.nan if v is None else v for v in np.ravel(x)], float) for x in (a, b))
    return len(a) == len(b) and np.allclose(a, b, rtol=rel, atol=1e-9, equal_nan=True)


@pytest.mark.skipif(not shutil.which("octave-cli"), reason="needs GNU Octave")
def test_matlab_and_python_agree(tmp_path):
    got = iter(octave(tmp_path))
    for q, views in ASKED:
        info = next(t for t in CATALOG["tables"] if t["id"] == q["data"])
        d = W.select(pd.read_parquet(ROOT / info["file"]), info, q)
        for v in views:
            a, what = next(got), (q["data"], v)
            if v["kind"] == "years":
                r = W.by_year(d, info, q, v.get("measure", "count"))
                assert a["n"] == len(d) and same(a["value"], r["value"]) and same(a["mean"], r["mean"]) and same([a["lo"], a["hi"]], [r["lo"], r["hi"]]), what
                assert "trend" not in r or same([a["trend"][k] for k in ("S", "z", "p", "slope", "lo", "hi", "start")], [r["trend"][k] for k in ("S", "z", "p", "slope", "lo", "hi", "start")], 1e-7), what
            elif v["kind"] == "months":
                r = W.by_month(d, info, q)
                assert all(same(a[k], r[k]) for k in ("mean", "lo", "hi")), what
            elif v["kind"] == "hours":
                assert same(a["count"], W.by_hour(d, info, v.get("clock", "standard"))), what
            elif v["kind"] == "histogram":
                r = W.spread(d, info, v["column"], v["edges"], v.get("unit"), v.get("log"))
                assert a["n"] == r["n"] and same(a["count"], r["counts"]) and same([a["mean"], a["sd"]], [r["mean"], r["sd"]]) and same(a["quantiles"], r["quantiles"]), what
            elif v["kind"] == "joint":
                r = W.joint(d, info, v["x"], v["column"], v["edges"], None, False, v.get("log"))
                assert same([a["rho"], a["lo"], a["hi"]], [r["rank"][k] for k in ("rho", "lo", "hi")]) and same(a["medians"], [[w["n"], w["median"], *w["ci"]] for w in r["medians"]]), what
            else:
                assert same(a["value"], W.density(d, info, q, v["smooth"])[0]), what
