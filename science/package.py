"""
Packs a dataset for an archive such as DesignSafe or Zenodo -> dist/<name>-<version>/ and .zip

    python science/package.py us-tornado

Renews SOURCES.json, DATA_DICTIONARY.csv and FLAGS.csv in datasets/<name>/, then writes all tables as CSV in full precision
beside the Parquet files, the tracks as GeoJSON, the documents, the code that made them, and the hash of every file.
dist/ is not in the repository: anybody can make the same package again.
"""
import hashlib
import importlib
import json
import shutil
import sys
import zipfile
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "pipeline")]
from science import provenance                                                             # noqa: E402

BUILDER = {"us-tornado": "us_tornado", "us-thunderstorm-wind": "us_wind", "station-wind": "station_wind", "compound": "compound", "tornado-wind-benchmark": "wind_benchmark"}
CODE = {"us-tornado": ["science/__init__.py", "science/provenance.py", "science/sources.csv", "science/registry.py", "science/linkage.py", "science/us_tornado.py", "science/validate_us_tornado.py", "science/examples_us_tornado.py", "science/package.py",
                       "pipeline/common.py", "pipeline/geography.py", "pipeline/tornado_link.py", "pipeline/tornado_survey.py", "pipeline/tornadoes.py", "pipeline/requirements.txt", "tests/conftest.py", "tests/test_registry.py", "tests/test_link.py", "tests/test_addresses.py", "datasets/registry/us-tornado.csv"],
        "us-thunderstorm-wind": ["science/__init__.py", "science/provenance.py", "science/sources.csv", "science/us_wind.py", "science/us_tornado.py", "science/validate_us_wind.py", "science/examples_us_wind.py", "science/examples_us_tornado.py", "science/package.py",
                                 "pipeline/common.py", "pipeline/geography.py", "pipeline/tornado_link.py", "pipeline/tornadoes.py", "pipeline/requirements.txt", "tests/conftest.py", "tests/test_us_wind.py"],
        "tornado-wind-benchmark": ["science/__init__.py", "science/wind_benchmark.py", "science/benchmark_score.py", "science/benchmark_directions.m", "science/ef_scale.csv", "science/examples_wind_benchmark.py", "science/examples_us_tornado.py", "science/package.py",
                                   "pipeline/common.py", "pipeline/requirements.txt", "tests/conftest.py", "tests/test_benchmark.py"],
        "compound": ["science/__init__.py", "science/compound.py", "science/zones.py", "science/zone_counties.csv", "science/together.py", "science/package.py", "pipeline/common.py", "pipeline/tornado_link.py", "pipeline/requirements.txt", "tests/conftest.py", "tests/test_compound.py", "assets/js/lab/together.js", "assets/js/lab/stats.js", "tests/together.mjs"],
        "station-wind": ["science/__init__.py", "science/provenance.py", "science/sources.csv", "science/station_wind.py", "science/gust_shape.py", "science/extremes.py", "science/extremes.m", "science/validate_station_wind.py", "science/cyclone_gusts.py", "science/cyclone_model.mjs", "science/us_tornado.py", "science/package.py",
                         "pipeline/common.py", "pipeline/geography.py", "pipeline/tornado_link.py", "pipeline/requirements.txt", "tests/conftest.py", "tests/test_extremes.py", "tests/test_extremes_m.py", "assets/js/lab/extremes.js", "assets/js/vortex.js", "assets/js/lab/passage.js", "tests/extremes.mjs", "tests/test_cyclone_gusts.py", "tests/landfall.mjs"]}


def documents(name):
    """The documents that are made from something else: sources with hashes, and the dictionary."""
    builder, home = importlib.import_module(f"science.{BUILDER[name]}"), ROOT / "datasets" / name
    (home / "SOURCES.json").write_text(json.dumps({"dataset": name, "version": builder.VERSION, "sources": builder.manifest() if hasattr(builder, "manifest") else provenance.manifest(builder.KEYS)}, indent=1, ensure_ascii=False), encoding="utf-8")
    words = pd.read_csv(ROOT / "science" / "dictionary" / f"{name}.csv", dtype=str, keep_default_na=False)
    for path in sorted((home / "data").glob("*.parquet")):
        have, said = list(pd.read_parquet(path).columns), set(words.loc[words["table"] == path.stem, "column"])
        missing = [c for c in have if c not in said and "*" not in said]
        gone = said - set(have) - {"*"}
        assert not missing and not gone, f"{path.stem}: not in the dictionary {missing}, not in the table {gone}"
    words.to_csv(home / "DATA_DICTIONARY.csv", index=False)
    flags = ROOT / "science" / "dictionary" / f"{name}-flags.csv"
    if flags.exists():
        shutil.copy(flags, home / "FLAGS.csv")
    return builder.VERSION


def geojson(tracks, path):
    """One line or point for each row that has a geometry, longitude first."""
    def shape(w):
        points = [[float(v) for v in p.split()] for p in w[w.index("(") + 1:-1].split(", ")]
        return {"type": "Point", "coordinates": points[0]} if w.startswith("POINT") else {"type": "LineString", "coordinates": points}
    with open(path, "w", encoding="utf-8") as f:
        f.write('{"type":"FeatureCollection","features":[\n')
        f.write(",\n".join(json.dumps({"type": "Feature", "id": t.tornado_id, "properties": {"tornado_id": t.tornado_id, "track_kind": t.track_kind}, "geometry": shape(t.wkt)}, separators=(",", ":")) for t in tracks.itertuples()))
        f.write("\n]}\n")


def main(name):
    version, home = documents(name), ROOT / "datasets" / name
    out = ROOT / "dist" / f"{name}-{version}"
    shutil.rmtree(out, ignore_errors=True)
    shutil.copytree(home, out)
    (out / "csv").mkdir()
    for path in sorted((home / "data").glob("*.parquet")):
        t = pd.read_parquet(path)
        for c in t:
            if str(t[c].dtype).startswith("datetime64"):
                t[c] = t[c].dt.strftime("%Y-%m-%dT%H:%M:%S")
        t.to_csv(out / "csv" / f"{path.stem}.csv", index=False)
        if "wkt" in t and "tornado_id" in t and path.stem == "tracks":
            geojson(t, out / "csv" / "tracks.geojson")
    for c in CODE[name]:
        (out / "code" / c).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(ROOT / c, out / "code" / c)
    sums = [(hashlib.sha256(p.read_bytes()).hexdigest(), p.relative_to(out).as_posix()) for p in sorted(out.rglob("*")) if p.is_file()]
    (out / "SHA256SUMS.txt").write_text("".join(f"{h}  {p}\n" for h, p in sums))
    with zipfile.ZipFile(out.parent / f"{out.name}.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(out.rglob("*")):
            z.write(p, Path(out.name) / p.relative_to(out))
    size = sum(p.stat().st_size for p in out.rglob("*") if p.is_file())
    print(f"{out.name}: {len(sums)} files, {size / 1e6:.0f} MB, zip {(out.parent / (out.name + '.zip')).stat().st_size / 1e6:.0f} MB")


if __name__ == "__main__":
    main(sys.argv[1])
