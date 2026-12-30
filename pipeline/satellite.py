"""
Satellite pictures: NOAA GridSat-B1 climate data record -> small infrared images.

    python pipeline/satellite.py              # one picture of every storm since 1980
    python pipeline/satellite.py --loops      # frames through the life of chosen storms

GridSat-B1 is every geostationary satellite put on one 0.07 degree grid, every 3 hours
since 1980, on a public NOAA bucket. A file is 45 MB, but the infrared window channel is
a single compressed block of about 9 MB, so only that block is downloaded.

Pictures are 16 degrees of latitude high, square on the ground, 240 x 240 pixels. The gray
level is the temperature: 0 is 310 K, 255 is 185 K. They are stored as contact sheets, one
WebP per season, so a page needs one request.
"""
import argparse
import json
import zlib
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timedelta, timezone

import h5py
import numpy as np
import requests
from PIL import Image

from common import CURATED, DATA, IMG, write_json

BUCKET = "https://noaa-cdr-gridsat-b1-pds.s3.amazonaws.com/data"
HALF, CELL, COLS = 8.0, 240, 12          # half-height in degrees, pixels, pictures per row
WARM, COLD = 310.0, 185.0
MISSING = -31999
_session = None


class Remote:
    """The parts of a remote file that h5py asks for, fetched in 128 kB pieces."""

    def __init__(self, url):
        self.url, self.pos, self.parts = url, 0, {}
        r = session().head(url, timeout=60)
        r.raise_for_status()
        self.size = int(r.headers["Content-Length"])

    def get(self, a, b):
        r = session().get(self.url, headers={"Range": f"bytes={a}-{b - 1}"}, timeout=180)
        r.raise_for_status()
        return r.content

    def seek(self, off, whence=0):
        self.pos = [0, self.pos, self.size][whence] + off
        return self.pos

    def tell(self):
        return self.pos

    def readinto(self, buf):
        n, out, step = min(len(buf), self.size - self.pos), b"", 1 << 17
        for i in range(self.pos // step, (self.pos + n - 1) // step + 1):
            if i not in self.parts:
                self.parts[i] = self.get(i * step, min((i + 1) * step, self.size))
            out += self.parts[i]
        cut = self.pos % step
        buf[:n] = out[cut:cut + n]
        self.pos += n
        return n

    def read(self, n=-1):
        buf = bytearray(self.size - self.pos if n < 0 else n)
        return bytes(buf[:self.readinto(buf)])


def session():
    global _session
    if _session is None:
        _session = requests.Session()
        _session.mount("https://", requests.adapters.HTTPAdapter(max_retries=5))
    return _session


def infrared(when):
    """The global infrared field at one 3-hourly time, in kelvin x 100 above 200 K."""
    f = Remote(f"{BUCKET}/{when:%Y}/GRIDSAT-B1.{when:%Y.%m.%d.%H}.v02r01.nc")
    with h5py.File(f, "r") as h:
        d = h["irwin_cdr"]
        info = d.id.get_chunk_info(0)
        shape, dtype, shuffled = d.shape[1:], d.dtype, d.shuffle
    raw = zlib.decompress(f.get(info.byte_offset, info.byte_offset + info.size))
    if shuffled:
        raw = np.frombuffer(raw, "u1").reshape(dtype.itemsize, -1).T.tobytes()
    return np.frombuffer(raw, dtype).reshape(shape)


def crop(field, lat, lon):
    """Bilinear, square on the ground around (lat, lon). Returns (uint8 image, share missing)."""
    wide = HALF / np.cos(np.radians(lat))
    y = (np.linspace(lat + HALF, lat - HALF, CELL) + 70) / 0.07
    x = (np.linspace(lon - wide, lon + wide, CELL) + 180) / 0.07
    y = np.clip(y, 0, field.shape[0] - 1.001)
    j, i = y.astype(int), np.floor(x).astype(int)
    fy, fx = (y - j)[:, None], (x - i)[None, :]
    w = field.shape[1]
    get = lambda dj, di: field[np.ix_(j + dj, (i + di) % w)].astype("f4")
    corners = [get(0, 0), get(0, 1), get(1, 0), get(1, 1)]
    bad = np.any([c == MISSING for c in corners], axis=0)
    t = (corners[0] * (1 - fy) * (1 - fx) + corners[1] * (1 - fy) * fx
         + corners[2] * fy * (1 - fx) + corners[3] * fy * fx) * 0.01 + 200
    gray = np.clip((WARM - t) / (WARM - COLD), 0, 1) * 255
    gray[bad] = 0
    return gray.round().astype("u1"), float(bad.mean())


def one_time(job):
    """All pictures wanted at one time: job = (time, [(key, lat, lon), ...])."""
    when, wanted = job
    try:
        field = infrared(when)
    except (requests.HTTPError, OSError, KeyError, zlib.error):
        return when, None
    return when, [(key, *crop(field, lat, lon)) for key, lat, lon in wanted]


def fetch(requests_, workers=8, note=""):
    """requests_: {key: (time, lat, lon)}. Returns {key: (image, share missing)}."""
    by_time = {}
    for key, (when, lat, lon) in requests_.items():
        by_time.setdefault(when, []).append((key, lat, lon))
    got = {}
    with ProcessPoolExecutor(workers) as pool:
        for k, (when, rows) in enumerate(pool.map(one_time, sorted(by_time.items())), 1):
            for key, img, bad in rows or []:
                got[key] = (img, bad)
            if k % 200 == 0:
                print(f"{note}{k}/{len(by_time)} times", flush=True)
    return got


def round3(t):
    """Nearest 3-hourly time."""
    t = t + timedelta(minutes=90)
    return t.replace(hour=t.hour // 3 * 3, minute=0, second=0, microsecond=0)


def position(rec, hour):
    """Storm center at an hour after the first point, linear between best-track points."""
    lon = np.unwrap(np.array(rec["lon"]) / 100, period=360)
    la, lo = np.interp(hour, rec["t"], np.array(rec["lat"]) / 100), np.interp(hour, rec["t"], lon)
    return float(la), float((lo + 180) % 360 - 180)


def start(rec):
    return datetime.strptime(rec["t0"], "%Y-%m-%dT%H:%MZ").replace(tzinfo=timezone.utc)


def seasons(first=1980):
    for path in sorted((DATA / "seasons").glob("*.json")):
        if int(path.stem) >= first:
            yield json.loads(path.read_text())


def sheet(images, path):
    rows = -(-len(images) // COLS)
    page = Image.new("L", (COLS * CELL, rows * CELL))
    for k, img in enumerate(images):
        page.paste(Image.fromarray(img), (k % COLS * CELL, k // COLS * CELL))
    path.parent.mkdir(parents=True, exist_ok=True)
    page.save(path, quality=58, method=6)


def merge_index(**parts):
    path = DATA / "images.json"
    index = json.loads(path.read_text()) if path.exists() else {}
    for k, v in parts.items():
        index[k] = {**index.get(k, {}), **v} if isinstance(v, dict) else v
    write_json(path, index)


def peaks():
    """One picture per storm at its strongest, or a few hours off when that frame is bad."""
    storms = json.loads((DATA / "storms.json").read_text())["columns"]
    at = dict(zip(storms["sid"], storms["at"]))
    todo, recs = {}, {}
    for s in seasons():
        for r in s["storms"]:
            t0, hour = start(r), at[r["sid"]] if at[r["sid"]] is not None else r["t"][-1] / 2
            recs[r["sid"]] = (s["season"], r, t0, hour)
            todo[r["sid"]] = 0
    good = {}
    for shift in (0, -3, 3, -6, 6, -12):
        ask = {}
        for sid in todo:
            _, r, t0, hour = recs[sid]
            when = round3(t0 + timedelta(hours=hour + shift))
            la, lo = position(r, (when - t0).total_seconds() / 3600)
            if abs(la) < 61:
                ask[sid] = (when, la, lo)
        got = fetch(ask, note=f"shift {shift:+d} h: ")
        for sid, (img, bad) in got.items():
            if bad < 0.12:
                good[sid] = (img, *ask[sid])
                todo.pop(sid)
        print(f"shift {shift:+d} h: {len(good)} good, {len(todo)} left", flush=True)
        if not todo:
            break
    index = {}
    for year in sorted({v[0] for v in recs.values()}):
        sids = [sid for sid, v in recs.items() if v[0] == year and sid in good]
        if not sids:
            continue
        name = f"sat/{year}.webp"
        sheet([good[s][0] for s in sids], IMG / name)
        index[str(year)] = {"file": f"assets/img/{name}", "cell": CELL, "cols": COLS, "sids": sids,
                            "when": [good[s][1].strftime("%Y-%m-%dT%H:%MZ") for s in sids],
                            "lat": [round(good[s][2], 2) for s in sids], "lon": [round(good[s][3], 2) for s in sids]}
    merge_index(sat=index, half=HALF)


def loops(step=6):
    """Frames every `step` hours for the storms listed in curated/loops.txt."""
    want = {line.split()[0] for line in (CURATED / "loops.txt").read_text().splitlines() if line.strip() and line[0] != "#"}
    ask, order = {}, {}
    for s in seasons():
        for r in s["storms"]:
            if r["sid"] not in want or (IMG / "sat" / "loops" / f"{r['sid']}.webp").exists():
                continue
            t0, strong = start(r), [t for t, w in zip(r["t"], r["w"]) if w and w >= 34] or r["t"]
            when = round3(t0 + timedelta(hours=strong[0]))
            while when <= t0 + timedelta(hours=strong[-1]):
                la, lo = position(r, (when - t0).total_seconds() / 3600)
                if abs(la) < 61:
                    ask[(r["sid"], when)] = (when, la, lo)
                    order.setdefault(r["sid"], []).append(when)
                when += timedelta(hours=step)
    got, index = fetch(ask, note="loops: "), {}
    for sid, times in order.items():
        keep = [t for t in times if (sid, t) in got and got[(sid, t)][1] < 0.12]
        if len(keep) < 3:
            continue
        name = f"sat/loops/{sid}.webp"
        sheet([got[(sid, t)][0] for t in keep], IMG / name)
        index[sid] = {"file": f"assets/img/{name}", "cell": CELL, "cols": COLS, "when": [t.strftime("%Y-%m-%dT%H:%MZ") for t in keep],
                      "lat": [round(ask[(sid, t)][1], 2) for t in keep], "lon": [round(ask[(sid, t)][2], 2) for t in keep]}
    merge_index(loops=index, half=HALF)
    print(len(index), "loops written")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    ap.add_argument("--loops", action="store_true")
    loops() if ap.parse_args().loops else peaks()
