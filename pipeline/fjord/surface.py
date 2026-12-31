"""
Step 2. What the ground is like, on the grid of the elevation: height with a clean shore, and from Sentinel-2 the true color of the surface
once the satellite's own light and shade are divided out, how green it is, where snow lies, where conifers and where birches grow.
The picture is of 12 July 2021, a day without a cloud. Contains modified Copernicus Sentinel data 2021.
"""

import json, math
from concurrent.futures import ThreadPoolExecutor
import numpy as np, rasterio
from scipy import ndimage as nd
from paths import WORK

SCENE = "sentinel-s2-l2a-cogs/32/V/LP/2021/7/S2B_32VLP_20210712_1_L2A/"
grid = json.loads((WORK / "grid.json").read_text())
X0, Y0, STEP, n = grid["x0"], grid["y0"], grid["step"], 2 ** grid["zoom"]
H = np.load(WORK / "height.npy").astype(float)
h, w = H.shape
lon = (X0 + (np.arange(w) + 0.5) / 256) / n * 360 - 180
lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * (Y0 + (np.arange(h) + 0.5) / 256) / n))))
LON, LAT = np.meshgrid(np.radians(lon), np.radians(lat))
# transverse Mercator on the WGS 84 ellipsoid, zone 32 (9 degrees east), Krueger's series to the third order: good to millimeters
a, f = 6378137.0, 1 / 298.257223563
N3 = f / (2 - f)
A = a / (1 + N3) * (1 + N3**2 / 4 + N3**4 / 64)
al = [N3 / 2 - 2 * N3**2 / 3 + 5 * N3**3 / 16, 13 * N3**2 / 48 - 3 * N3**3 / 5, 61 * N3**3 / 240]
q = 2 * math.sqrt(N3) / (1 + N3)
t = np.sinh(np.arctanh(np.sin(LAT)) - q * np.arctanh(q * np.sin(LAT)))
d = LON - math.radians(9)
xi, et = np.arctan2(t, np.cos(d)), np.arctanh(np.sin(d) / np.sqrt(1 + t * t))
E = 500000 + 0.9996 * A * (et + sum(c * np.cos(2 * k * xi) * np.sinh(2 * k * et) for k, c in enumerate(al, 1)))
NN = 0.9996 * A * (xi + sum(c * np.sin(2 * k * xi) * np.cosh(2 * k * et) for k, c in enumerate(al, 1)))


def band(b):
    """One band of the scene on my grid, bilinear."""
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR"), rasterio.open(
        f"/vsicurl/https://sentinel-cogs.s3.us-west-2.amazonaws.com/{SCENE}{b}.tif"
    ) as s:
        T = s.transform
        r = abs(T.a)
        c0, c1 = int((E.min() - T.c) / r) - 4, int((E.max() - T.c) / r) + 5
        r0, r1 = int((T.f - NN.max()) / r) - 4, int((T.f - NN.min()) / r) + 5
        c1 = min(c1, s.width)
        D = s.read(1, window=((r0, r1), (c0, c1))).astype("float32")
        u = (E - T.c) / r - 0.5 - c0
        v = (T.f - NN) / r - 0.5 - r0
    i = np.clip(np.floor(u).astype(int), 0, D.shape[1] - 2)
    j = np.clip(np.floor(v).astype(int), 0, D.shape[0] - 2)
    fu, fv = np.clip(u - i, 0, 1), np.clip(v - j, 0, 1)
    return b, (D[j, i] * (1 - fu) + D[j, i + 1] * fu) * (1 - fv) + (D[j + 1, i] * (1 - fu) + D[j + 1, i + 1] * fu) * fv


if not (WORK / "sentinel.npy").exists():
    with ThreadPoolExecutor(5) as ex:
        D = dict(ex.map(band, ["B02", "B03", "B04", "B08", "B11"]))  # blue, green, red, near and short-wave infrared
    np.save(WORK / "sentinel.npy", np.stack([D[b] for b in ("B02", "B03", "B04", "B08", "B11")], -1).astype("float16"))
S = np.load(WORK / "sentinel.npy").astype("float32") / 10000
sea = H < 1.6
lab, n = nd.label(sea)
assert sea[1160, 1080]
sea = lab == lab[1160, 1080]
land = nd.distance_transform_edt(~sea) * STEP
wet = nd.distance_transform_edt(sea) * STEP
h = np.where(sea, -np.minimum(30, 0.9 * (wet - STEP / 2) + 1.0), np.maximum(H, np.minimum(0.55 * land, 4.0)))
gy, gx = np.gradient(nd.gaussian_filter(H, 0.8), STEP)
nz = 1 / np.sqrt(1 + gx**2 + gy**2)
nx, ny = -gx * nz, gy * nz
slope = np.hypot(gx, gy)  # x east, y north
az, el = math.radians(168.5), math.radians(49.4)
L = np.array([math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)])  # sun at the time of the picture, 11:14 UTC
hor = np.full(H.shape, -1.0)
d = 1.0
while d * STEP < 5000:
    dx, dy = L[0] / math.cos(el) * d, -L[1] / math.cos(el) * d
    b = nd.shift(H, (-dy, -dx), order=1, mode="nearest")
    hor = np.maximum(hor, (b - H) / (d * STEP))
    d *= 1.18 if d > 10 else 1.3
seen = np.clip((math.tan(el) - hor) / 0.10 + 0.5, 0, 1)
seen = nd.gaussian_filter(seen, 0.7)
cosi = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1)
view = 0.5 + 0.5 * nz
K = np.array([0.36, 0.26, 0.20, 0.13, 0.08])  # sky light by color: much in blue, little in infrared
E = seen[..., None] * cosi[..., None] + K * view[..., None]
A = S * (math.sin(el) + K) / np.maximum(E, 0.10)
A = np.clip(A, 0, 0.95)
ndvi = (A[..., 3] - A[..., 2]) / (A[..., 3] + A[..., 2] + 1e-4)
ndsi = (S[..., 1] - S[..., 4]) / (S[..., 1] + S[..., 4] + 1e-4)
snow = np.clip((ndsi - 0.25) / 0.25, 0, 1) * np.clip((A[..., 1] - 0.16) / 0.14, 0, 1) * (H > 500)
lake = (~sea) & (S[..., 3] < 0.05) & (slope < 0.10) & (H > 5)
green = np.clip((ndvi - 0.38) / 0.30, 0, 1) * (1 - snow)
# forest: green, below the tree line, and dark in the short-wave infrared, where meadows and heath are bright
line = 720 + 120 * nd.gaussian_filter(np.random.default_rng(3).normal(size=H.shape), 14) * 30
meadow = np.clip((A[..., 4] - 0.185) / 0.05, 0, 1) * np.clip((0.55 - slope) / 0.25, 0, 1)
wood = np.clip((ndvi - 0.50) / 0.16, 0, 1) * np.clip((line - H) / 130, 0, 1) * (1 - 0.92 * meadow)
wood[sea | lake] = 0
nir = nd.gaussian_filter(A[..., 3], 1.0)
conifer = np.clip((0.335 - nir) / 0.09, 0, 1) * np.clip((ndvi - 0.45) / 0.2, 0, 1)
rgb = np.stack([nd.gaussian_filter(np.clip(A[..., i], 0, 0.9), 0.6) for i in (2, 1, 0)], -1)
sure = np.clip((E[..., 2] - 0.30) / 0.30, 0, 1)[..., None]
kind = np.array([0.120, 0.114, 0.100]) * (1 - green[..., None]) + np.array([0.034, 0.055, 0.024]) * green[..., None]
rgb = rgb * sure + kind * (1 - sure)  # in deep shade the picture says little: typical colors there
np.savez(
    WORK / "maps.npz",
    h=h.astype("float32"),
    rgb=rgb.astype("float32"),
    green=green.astype("float32"),
    snow=nd.gaussian_filter(snow, 0.5).astype("float32"),
    wood=wood.astype("float32"),
    conifer=conifer.astype("float32"),
    lake=lake,
    sea=sea,
    slope=slope.astype("float32"),
    step=STEP,
)
print(
    "land colors (median) forest",
    np.round(np.median(rgb[wood > 0.6], 0), 3),
    "rock",
    np.round(np.median(rgb[(green < 0.1) & (snow < 0.1) & ~sea & ~lake], 0), 3),
    "| forest",
    round(float((wood > 0.5).sum() * STEP**2 / 1e6), 1),
    "km2, conifers",
    round(float(((conifer > 0.5) & (wood > 0.5)).sum() * STEP**2 / 1e6), 1),
    "km2",
)
