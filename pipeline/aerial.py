"""
Aerial pictures after landfall, from NOAA Emergency Response Imagery.

    python pipeline/aerial.py

NOAA's Remote Sensing Division flies the coast after major storms and puts the
orthophotos on a public bucket. curated/aerial.csv lists the crops the site shows; this
script cuts them out, stitching neighboring tiles. Only the pixels needed are read.
"""
import csv
import json
import os
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
os.environ.setdefault("GDAL_HTTP_MAX_RETRY", "4")

import numpy as np
import pyarrow.parquet as pq
import rasterio
from PIL import Image
from rasterio.crs import CRS
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from rasterio.vrt import WarpedVRT

from common import CURATED, DATA, IMG, RAW, download, write_json
from satellite import merge_index

BUCKET = "https://noaa-eri-pds.s3.amazonaws.com/"
WIDTH, HEIGHT = 1400, 934


def tile_index():
    path = download(BUCKET + "noaa_eri_pds.parquet", RAW / "noaa_eri_pds.parquet")
    t = pq.read_table(path, columns=["location", "datetime", "geometry_bbox"]).to_pandas()
    t["file"] = t["location"].str.replace(BUCKET, "", regex=False)
    t["folder"] = t["file"].str.rsplit("/", n=1).str[0]
    for side in ("xmin", "ymin", "xmax", "ymax"):
        t[side] = [b[side] for b in t["geometry_bbox"]]
    return t


def window(lat, lon, meters):
    dx = meters / 2 / (111320 * np.cos(np.radians(lat)))
    dy = meters * HEIGHT / WIDTH / 2 / 110900
    return lon - dx, lat - dy, lon + dx, lat + dy


def read_tile(job):
    """The window out of one tile, north up. Zeros where the tile has nothing."""
    file, box = job
    lon = (box[0] + box[2]) / 2
    with rasterio.open("/vsicurl/" + BUCKET + file) as src:
        # Some 2008 and 2011 files have UTM coordinates but do not say so.
        crs = src.crs or CRS.from_epsg(26900 + int((lon + 180) // 6) + 1)
        with WarpedVRT(src, src_crs=crs, crs="EPSG:4326", resampling=Resampling.cubic, width=WIDTH, height=HEIGHT,
                       transform=from_bounds(*box, WIDTH, HEIGHT)) as v:
            img = np.moveaxis(v.read(indexes=[1, 2, 3]), 0, -1)
    img[(img > 252).all(axis=-1)] = 0 if src.crs is None else 255     # white margins of the same files
    return img


def cut(pool, tiles, folder, where, path, gray=False):
    """Make one picture unless it is there already. Returns the first tile used."""
    box = window(*where)
    t = tiles[(tiles.folder == folder) & (tiles.xmin < box[2]) & (tiles.xmax > box[0]) & (tiles.ymin < box[3]) & (tiles.ymax > box[1])]
    if not path.exists():
        page = np.zeros((HEIGHT, WIDTH, 3), "u1")
        for img in pool.map(read_tile, [(f, box) for f in t["file"]]):
            hole = page.max(axis=-1) == 0
            page[hole] = img[hole]
        empty = page.max(axis=-1) == 0
        img = brighten(page)
        img[empty] = 255
        if gray:
            img = np.repeat(img.mean(axis=-1, keepdims=True).astype("u1"), 3, axis=-1)
        Image.fromarray(img).save(path, quality=66, method=5)
        print(f"{path.stem:44s} missing {empty.mean():.1%}", flush=True)
    return t.iloc[0]


def brighten(img):
    """Same gentle stretch for every picture: 0.5 and 99.5 percentile, then a mild gamma."""
    seen = img[img.max(axis=-1) > 0]
    lo, hi = np.percentile(seen, 0.5), np.percentile(seen, 99.5)
    out = np.clip((img.astype("f4") - lo) / max(hi - lo, 60), 0, 1) ** 0.82 * 255
    return out.round().astype("u1")


def main():
    storms = json.loads((DATA / "storms.json").read_text())["columns"]
    sid = {(y, n): i for i, y, n in zip(storms["sid"], storms["season"], storms["name"])}
    rows = list(csv.DictReader(open(CURATED / "aerial.csv", encoding="utf-8")))
    tiles, folder = tile_index(), IMG / "aerial"
    folder.mkdir(parents=True, exist_ok=True)

    def one(r):
        where = (float(r["lat"]), float(r["lon"]), float(r["meters"]))
        stem = f"{r['year']}-{r['name']}-{r['place'].split(',')[0]}".lower().replace(" ", "-")
        tile = cut(pool, tiles, f"{r['event']}/{r['set']}", where, folder / f"{stem}.webp", bool(r["gray"]))
        entry = {"file": f"assets/img/aerial/{stem}.webp", "w": WIDTH, "h": HEIGHT, "place": r["place"], "text": r["text"],
                 "meters": int(where[2]), "date": str(tile["datetime"])[:10], "source": BUCKET + tile["file"]}
        if r["before_event"]:
            cut(pool, tiles, f"{r['before_event']}/{r['before_set']}", where, folder / f"{stem}-before.webp")
            entry["before"] = {"file": f"assets/img/aerial/{stem}-before.webp", "label": r["before_label"]}
        return sid.get((int(r["year"]), r["name"]), f"{r['name']} {r['year']}"), entry

    index = {}
    with ProcessPoolExecutor(8) as pool, ThreadPoolExecutor(4) as threads:
        for key, entry in threads.map(one, rows):
            index.setdefault(key, []).append(entry)
    merge_index(aerial=index)
    print(sum(map(len, index.values())), "aerial pictures listed")


if __name__ == "__main__":
    main()          # delete a picture in assets/img/aerial to have it cut again
