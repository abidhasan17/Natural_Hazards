"""Paths and small helpers shared by the pipeline scripts."""
import json
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"            # what the website reads (in git)
IMG = ROOT / "assets" / "img"   # pictures the website shows (in git)
RAW = ROOT / "raw"              # downloads, large, never committed
CURATED = ROOT / "pipeline" / "curated"   # tables typed by hand, with sources


def download(url, path, force=False):
    """Fetch a file once. Delete it from raw/ (or pass force=True) to refresh."""
    path = Path(path)
    if path.exists() and not force:
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(path.suffix + ".part")
    with requests.get(url, stream=True, timeout=120) as r:
        r.raise_for_status()
        with open(part, "wb") as f:
            for block in r.iter_content(1 << 20):
                f.write(block)
    part.rename(path)
    print(f"downloaded {path.name}, {path.stat().st_size / 1e6:.1f} MB")
    return path


def write_json(path, obj):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, separators=(",", ":"), ensure_ascii=False, allow_nan=False), encoding="utf-8")       # browsers cannot read NaN
