"""
Pictures of what tornadoes left behind.

    python pipeline/tornado_pictures.py      # after tornadoes.py

curated/tornado_pictures.csv lists them. aerial: NOAA Emergency Response Imagery, cut as in
aerial.py. sentinel: pairs of Sentinel-2 scenes, 10 m, from the open bucket on AWS.
Existing pictures are kept; delete one in assets/img/tornado to have it cut again.
"""
import csv
import json
import os
import re
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")

import numpy as np
import rasterio
import requests
from PIL import Image
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from rasterio.vrt import WarpedVRT
from rasterio.warp import transform

from aerial import BUCKET, HEIGHT, WIDTH, brighten, read_tile, tile_index, window
from common import CURATED, DATA, IMG, write_json

SCENES = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/"
OUT = IMG / "tornado"
BANDS, COLS, ROWS = "CDEFGHJKLMNPQRSTUVWX", "ABCDEFGHJKLMNPQRSTUVWXYZ", "ABCDEFGHJKLMNPQRSTUV"


def grid_square(lat, lon):
    """Folder of the 100 km square of the military grid that holds a point, e.g. '16/S/CF'."""
    zone = int((lon + 180) // 6) + 1
    (e,), (n,) = transform("EPSG:4326", f"EPSG:{32600 + zone}", [lon], [lat])
    col, row = COLS[(zone - 1) % 3 * 8 + int(e // 1e5) - 1], ROWS[(int(n // 1e5) + (0 if zone % 2 else 5)) % 20]
    band = "S" if BANDS[int((lat + 80) // 8)] == "R" and row in "ABCDE" else BANDS[int((lat + 80) // 8)]
    return f"{zone}/{band}/{col}{row}"


def scenes(box, day):
    """True-color files of one day that touch a box."""
    y, m, d = day.split("-")
    squares = {grid_square(la, lo) for la in (box[1], (box[1] + box[3]) / 2, box[3]) for lo in (box[0], (box[0] + box[2]) / 2, box[2])}
    found = []
    for s in sorted(squares):
        x = requests.get(SCENES, params={"list-type": 2, "delimiter": "/", "prefix": f"sentinel-s2-l2a-cogs/{s}/{int(y)}/{int(m)}/"}, timeout=60).text
        found += [p + "TCI.tif" for p in re.findall(r"<Prefix>([^<]+/S2[^<]+/)</Prefix>", x) if f"_{y}{m}{d}_" in p]
    return found


def satellite(box, day):
    page = np.zeros((HEIGHT, WIDTH, 3), "u1")
    for f in scenes(box, day):
        with rasterio.open("/vsicurl/" + SCENES + f) as src, WarpedVRT(src, crs="EPSG:4326", resampling=Resampling.cubic, width=WIDTH, height=HEIGHT, transform=from_bounds(*box, WIDTH, HEIGHT)) as v:
            img = np.moveaxis(v.read(indexes=[1, 2, 3]), 0, -1)
        hole = page.max(axis=-1) == 0
        page[hole] = img[hole]
    if (page.max(axis=-1) == 0).mean() > 0.02:
        raise SystemExit(f"Sentinel-2 on {day} leaves part of the picture empty")
    return np.clip((page / 255.0) ** 0.86 * 262, 0, 255).astype("u1")


def main():
    t = json.loads((DATA / "tornadoes.json").read_text())
    number = {name: str(t["id"][int(i)]) for i, name in t["name"].items()}
    tiles, index = tile_index(), {}
    OUT.mkdir(parents=True, exist_ok=True)
    for r in csv.DictReader(open(CURATED / "tornado_pictures.csv", encoding="utf-8")):
        stem = re.sub(r"[^a-z0-9]+", "-", (r["tornado"].split(",")[0] + "-" + r["place"].split(",")[0]).lower()).strip("-")
        box, path = window(float(r["lat"]), float(r["lon"]), float(r["meters"])), OUT / f"{stem}.webp"
        entry = {"kind": r["kind"], "file": f"assets/img/tornado/{stem}.webp", "w": WIDTH, "h": HEIGHT, "place": r["place"], "text": r["text"], "meters": int(r["meters"])}
        if r["kind"] == "aerial":
            q = tiles[tiles["file"].str.startswith(r["folder"] + "/") & (tiles.xmin < box[2]) & (tiles.xmax > box[0]) & (tiles.ymin < box[3]) & (tiles.ymax > box[1])]
            q = q[q["datetime"].astype(str).str[:10] == r["after"]] if (q["datetime"].astype(str).str[:10] == r["after"]).any() else q
            if not path.exists():
                page = np.zeros((HEIGHT, WIDTH, 3), "u1")
                with ProcessPoolExecutor(2) as pool:                     # each worker holds a whole tile
                    for img in pool.map(read_tile, [(f, box) for f in q["file"]]):
                        hole = page.max(axis=-1) == 0
                        page[hole] = img[hole]
                Image.fromarray(brighten(page)).save(path, quality=68, method=5)
                print(path.name, f"empty {(page.max(axis=-1) == 0).mean():.1%}", path.stat().st_size // 1000, "kB", flush=True)
            entry |= {"credit": f"NOAA National Geodetic Survey, photographed {r['after']}. Public domain.", "source": BUCKET + q["file"].iloc[0]}
        else:
            for day, p in ((r["after"], path), (r["before"], OUT / f"{stem}-before.webp")):
                if not p.exists():
                    Image.fromarray(satellite(box, day)).save(p, quality=72, method=5)
                    print(p.name, p.stat().st_size // 1000, "kB", flush=True)
            entry |= {"label": r["after"], "before": {"file": f"assets/img/tornado/{stem}-before.webp", "label": r["before"]},
                      "credit": f"Contains modified Copernicus Sentinel data {' and '.join(sorted({r['before'][:4], r['after'][:4]}))}. Sentinel-2, 10 m.", "source": "https://registry.opendata.aws/sentinel-2-l2a-cogs/"}
        index.setdefault(number[r["tornado"]], []).append(entry)
    write_json(DATA / "tornado-images.json", index)
    print(sum(map(len, index.values())), "pictures for", len(index), "tornadoes")


if __name__ == "__main__":
    main()
