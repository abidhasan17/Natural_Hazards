"""
What the app keeps on a device.

    python pipeline/app.py           # before you publish a change
    python pipeline/app.py --check   # only says whether it is up to date

Writes into sw.js the files that the app loads when it is installed, with a number made from their contents: a new
number makes every installed app load them again. Writes data/offline.json: the packs of data one can keep on the
app page, with their size on the way and on the device.
"""
import gzip
import hashlib
import json
import re
import sys

from common import DATA, ROOT

SHELL = ["index.html", "manifest.webmanifest", "assets/css/*", "assets/js/**/*.js", "assets/fonts/*.woff2", "assets/fjord/*.jpg", "assets/img/icon.svg", "assets/img/app/icon-192.png", "data/offline.json", "data/map-front.json"]
# Goes with every pack: maps, towns, costs, research, the shares of deaths, the recount. The forecast needs a network.
SHARED = ["data/map-*", "data/other-losses.json", "data/research.json", "data/pictures.json", "data/checks.json", "data/csv/tables.json"]
PACKS = [
    ("hurricanes", "Hurricanes", "13 thousand storms worldwide since 1842, every season", ["data/storms.json", "data/tracks.bin", "data/losses.json", "data/images.json", "data/storm-floods.json", "data/seasons/*"]),
    ("hurricane-pictures", "Pictures of hurricanes", "Satellite pictures and loops, aerial photos of the damage", ["assets/img/sat/*.webp", "assets/img/sat/loops/*", "assets/img/aerial/*"]),
    ("tornadoes", "Tornadoes, United States", "Every tornado since 1950 with survey texts and pictures", ["data/tornado*.json", "data/radars.json", "data/tornado/*", "assets/img/tornado/*"]),
    ("canada", "Tornadoes, Canada", "1980 to 2009 and since 2017", ["data/canada-*.json", "data/canada-tornado/*"]),
    ("winds", "Thunderstorm winds", "Every report since 1955", ["data/storm-winds.json", "data/storm-winds/*"]),
    ("floods", "Floods", "Worldwide since 1985, the United States since 1996", ["data/floods.json", "data/floods/*", "data/flood-insurance.json", "data/world-floods.json", "data/world-floods/*"]),
    ("winter", "Winter storms", "Since 1900", ["data/winter-storms.json", "data/winter-storms/*"]),
    ("fires", "Wildfires", "Outlines since 1910", ["data/wildfires.json", "data/wildfires/*"]),
    ("workbench", "Research workbench", "One table for each hazard, to ask your own questions", ["datasets/catalog.json", "datasets/tables/*", "datasets/us-tornado/validation.json", "assets/vendor/parquet.js", "science/workbench.py", "science/workbench.m"]),
    ("earth", "Earthquakes, tsunamis and eruptions", "Worldwide", ["data/earthquakes.json", "data/earthquakes/*", "data/tsunamis.json", "data/tsunamis/*", "data/sea.json", "data/eruptions.json", "data/eruptions/*"]),
]


def files(patterns):
    out = sorted({p for q in patterns for p in ROOT.glob(q) if p.is_file()})
    if not out:
        raise SystemExit(f"nothing found for {patterns}")
    return out


def mark(paths):
    h = hashlib.sha1()
    for p in paths:
        h.update(p.relative_to(ROOT).as_posix().encode() + hashlib.sha1(p.read_bytes()).digest())
    return h.hexdigest()[:10]


def pack(key, name, text, patterns):
    f = files(patterns)
    way = lambda b: len(gzip.compress(b, 5)) if b[:4] != b"RIFF" else len(b)
    return {"key": key, "name": name, "text": text, "version": mark(f), "load": sum(way(p.read_bytes()) for p in f), "size": sum(p.stat().st_size for p in f), "files": [p.relative_to(ROOT).as_posix() for p in f]}


def main():
    offline = json.dumps([pack("shared", "Maps and shared tables", "", SHARED), *(pack(*p) for p in PACKS)], separators=(",", ":"), ensure_ascii=False)
    old, worker = DATA / "offline.json", ROOT / "sw.js"
    fresh = old.exists() and old.read_text(encoding="utf-8") == offline
    if "--check" not in sys.argv:
        old.write_text(offline, encoding="utf-8")
    shell, text = files(SHELL), worker.read_text(encoding="utf-8")
    listed = ["./"] + [p.relative_to(ROOT).as_posix() for p in shell if p.name != "index.html"]
    new = re.sub(r'(?m)^const VERSION = .*$', lambda _: f'const VERSION = "{mark(shell)}";', text)
    new = re.sub(r'(?m)^const SHELL = .*$', lambda _: f"const SHELL = {json.dumps(listed)};", new)
    if "--check" in sys.argv:
        raise SystemExit(None if fresh and new == text else "run python pipeline/app.py")
    worker.write_text(new, encoding="utf-8")
    print(f"{len(listed)} files at the start, {sum(p.stat().st_size for p in shell) / 1e6:.1f} MB; packs:", *(f"{p['name']} {p['load'] / 1e6:.1f} of {p['size'] / 1e6:.1f} MB, {len(p['files'])} files" for p in json.loads(offline)), sep="\n   ")


if __name__ == "__main__":
    main()
