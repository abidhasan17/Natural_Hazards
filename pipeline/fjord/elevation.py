"""Step 1. Elevation around the Geirangerfjord from the open Terrain Tiles on AWS (Terrarium coding), joined to one grid in meters."""

import io, math, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
import json
from paths import WORK

Z, W, E, S, N = 13, 6.80, 7.30, 62.03, 62.20
n = 2**Z
X = lambda lon: (lon + 180) / 360 * n
Y = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
x0, x1, y0, y1 = int(X(W)), int(X(E)), int(Y(N)), int(Y(S))


def get(t):
    x, y = t
    for k in range(3):
        try:
            return t, np.asarray(
                Image.open(
                    io.BytesIO(
                        urllib.request.urlopen(
                            f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png", timeout=40
                        ).read()
                    )
                ).convert("RGB")
            ).astype(float)
        except Exception as e:
            err = e
    raise err


with ThreadPoolExecutor(12) as ex:
    T = dict(ex.map(get, [(x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]))
H = np.block(
    [[T[x, y][..., 0] * 256 + T[x, y][..., 1] + T[x, y][..., 2] / 256 - 32768 for x in range(x0, x1 + 1)] for y in range(y0, y1 + 1)]
)
step = 40075016.686 / n / 256 * math.cos(math.radians((N + S) / 2))
np.save(WORK / "height.npy", H.astype("float32"))
print("grid", H.shape, "step %.2f m" % step, "heights", H.min(), H.max(), "tiles", len(T))
(WORK / "grid.json").write_text(json.dumps({"zoom": Z, "x0": x0, "y0": y0, "step": step}))
