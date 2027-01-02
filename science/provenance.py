"""
Where the original files came from: name, address, day of retrieval, license and hash of every file that goes into a dataset.

    python science/provenance.py            # lists the sources and says which files are missing
    python science/provenance.py --fetch    # downloads what is missing into raw/

science/sources.csv is the list. The files themselves stay in raw/, which is not in the repository; a manifest in every
dataset holds their hashes, so that anybody can tell whether they have the same ones.
"""
import csv
import hashlib
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
RAW, HERE, DATASETS = ROOT / "raw", Path(__file__).resolve().parent, ROOT / "datasets"
S = requests.Session()
S.headers["User-Agent"] = "natural-hazards-record/1.0"


def sources():
    return {r["key"]: r for r in csv.DictReader(open(HERE / "sources.csv", encoding="utf-8"))}


def files(key):
    """The files of a source in raw/, newest version only where the publisher keeps several side by side."""
    best = {}
    for p in sorted(RAW.glob(sources()[key]["files"])):
        m = re.match(r"(.+_d\d{4})_c(\d{8})", p.name)
        best[m[1] if m else p.name] = p                        # sorted by name, so the last version wins
    return sorted(best.values())


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def manifest(keys):
    """One entry for each source, with every file: name, address, time of retrieval in UTC, size and SHA-256."""
    out = []
    for k in keys:
        r, found = sources()[k], files(k)
        if not found:
            raise SystemExit(f"{k}: no file in raw/ matches {r['files']}; run python science/provenance.py --fetch")
        with ThreadPoolExecutor(4) as pool:
            hashes = list(pool.map(sha256, found))
        whole = not r["url"].endswith("/")
        out.append({"key": k, "name": r["name"], "publisher": r["publisher"], "url": r["url"], "license": r["license"], "terms": r["terms"], "cite": r["cite"],
                    "files": [{"file": p.name, "url": r["url"] if whole else r["url"] + p.name, "retrieved_utc": datetime.fromtimestamp(p.stat().st_mtime, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                               "bytes": p.stat().st_size, "sha256": h} for p, h in zip(found, hashes)]})
    return out


def get(url, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    r = S.get(url, timeout=300)
    r.raise_for_status()
    part = path.with_suffix(path.suffix + ".part")
    part.write_bytes(r.content)
    part.rename(path)
    print("  ", path.name, f"{len(r.content) / 1e6:.1f} MB", flush=True)


def fetch():
    """What is missing. Storm Events keeps old versions beside new ones: the newest of each year is taken."""
    listing, jobs = None, []
    for k, r in sources().items():
        if k.startswith("storm_events") and r["url"].endswith("/"):
            listing = listing or S.get(r["url"], timeout=60).text
            kind, new = re.search(r"StormEvents_(\w+)-", r["files"])[1], {}
            for name, year, made in re.findall(rf"(StormEvents_{kind}-ftp_v1\.0_d(\d{{4}})_c(\d{{8}})\.csv\.gz)", listing):
                new[year] = max(new.get(year, ("", "")), (made, name))
            jobs += [(r["url"] + name, RAW / "stormevents" / name) for _, name in new.values()]
        elif "*" not in r["files"] and not r["url"].startswith("https://services.dat") and not r["url"].endswith(".tgz"):     # those two: pipeline/tornado_survey.py, geography.py
            jobs.append((r["url"], RAW / r["files"]))
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda j: get(*j), [j for j in jobs if not j[1].exists()]))


if __name__ == "__main__":
    if "--fetch" in sys.argv:
        fetch()
    for k, r in sources().items():
        f = files(k)
        print(f"{k:26s} {len(f):3d} files {sum(p.stat().st_size for p in f) / 1e6:8.1f} MB  {r['publisher']}" if f else f"{k:26s} MISSING")
