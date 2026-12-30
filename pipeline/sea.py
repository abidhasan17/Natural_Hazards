"""
Depth of the sea every quarter of a degree, for tsunami travel times in the browser.

    python pipeline/sea.py

From NOAA NCEI's ETOPO 2022 (60 arc-second, bedrock), read at every fifth minute of arc. A cell is sea when at
least four of its nine samples are. Stored is the square root of the depth, which the speed of a tsunami follows.
"""
import base64
import gzip
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import requests

from common import DATA, RAW, write_json

URL = "https://www.ngdc.noaa.gov/thredds/dodsC/global/ETOPO2022/60s/60s_bed_elev_netcdf/ETOPO_2022_v1_60s_N90W180_bed.nc.dods?z.z"
STEP = 2.4                                       # steps of the stored number per square root of a meter


def band(k):
    """Fifteen degrees of latitude."""
    a = 2 + k * 900
    for wait in (2, 8, 20, 60):
        try:
            r = requests.get(f"{URL}%5B{a}:5:{a + 895}%5D%5B2:5:21597%5D", timeout=(20, 120))
            i = r.content.index(b"Data:\n") + 6                       # then two counts of four bytes, then the numbers
            return np.frombuffer(r.content[i + 8:], ">f4")[:180 * 4320].reshape(180, 4320).astype("f4")
        except (requests.RequestException, ValueError):
            time.sleep(wait)
    raise SystemExit("ETOPO does not answer")


def main():
    path = RAW / "etopo_5min.npy"
    if not path.exists():
        with ThreadPoolExecutor(4) as pool:
            np.save(path, np.vstack(list(pool.map(band, range(12)))))
    z = np.load(path)[::-1]                      # the file runs from south to north
    at = lambda lat, lon: z[int((90 - lat) * 12), int((lon + 180) * 12)]
    if not (at(28, 86.9) > 4000 and at(11.35, 142.2) < -7000):       # the Himalaya and the Mariana Trench
        raise SystemExit("the grid is not the right way round")
    root = np.sqrt(np.clip(-z, 0, None)).reshape(720, 3, 1440, 3).transpose(0, 2, 1, 3).reshape(720, 1440, 9)
    wet = root > 0
    n = wet.sum(axis=2)
    mean = np.where(n > 0, root.sum(axis=2) / np.maximum(n, 1), 0)
    code = np.where(n >= 4, np.clip(np.round(mean * STEP), 1, 255), 0).astype("u1")
    write_json(DATA / "sea.json", {"w": 1440, "h": 720, "step": STEP, "source": "NOAA NCEI ETOPO 2022", "z": base64.b64encode(gzip.compress(code.tobytes(), 9, mtime=0)).decode()})
    print(f"{(code > 0).mean():.1%} sea, deepest cell {(code.max() / STEP) ** 2:.0f} m, {(DATA / 'sea.json').stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
