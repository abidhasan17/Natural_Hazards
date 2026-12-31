"""
Mountains and the sun: what a camera sees on the coarse grid, which places the sun reaches, and where the sun can stand at 62.1 degrees north.
Run it to see a view under twenty possible suns before spending an hour on the real picture: python suns.py winds
"""

import json, math, sys
import numpy as np
from numba import njit, prange
from PIL import Image, ImageDraw
import terrain as T
from paths import HERE, WORK

STEP, X0, Y0 = T.STEP, T.X0, T.Y0
h = T.M["h"].astype("float32")
wood = T.M["wood"].astype("float32")
h = np.where(h < 0.5, 0, h)
top = h + np.where(wood > 0.45, 11.0 * np.minimum(1, wood * 1.3), 0).astype("float32")
rgb = T.M["rgb"].astype("float32")
gy, gx = np.gradient(top, STEP)
L = np.sqrt(gx * gx + gy * gy + 1)


@njit(fastmath=True, inline="always")
def at(a, x, y):
    c = (x + X0) / STEP
    r = (Y0 - y) / STEP
    i, j = int(r), int(c)
    i = min(max(i, 0), a.shape[0] - 2)
    j = min(max(j, 0), a.shape[1] - 2)
    u, v = min(max(r - i, 0.0), 1.0), min(max(c - j, 0.0), 1.0)
    return (a[i, j] * (1 - v) + a[i, j + 1] * v) * (1 - u) + (a[i + 1, j] * (1 - v) + a[i + 1, j + 1] * v) * u


@njit(parallel=True, fastmath=True)
def look(top, h, ex, ey, ez, yaw, pitch, f, w, hh):
    """Distance of what each pixel sees; -1 sky, negative distances below -1 water."""
    o = np.empty((hh, w), np.float32)
    for r in prange(hh):
        for c in range(w):
            X = (2 * (c + 0.5) / w - 1) * f
            Y = (1 - 2 * (r + 0.5) / hh) * f * hh / w
            fx = math.cos(pitch) - Y * math.sin(pitch)
            dz = math.sin(pitch) + Y * math.cos(pitch)
            dx = math.cos(yaw) * fx + math.sin(yaw) * X
            dy = math.sin(yaw) * fx - math.cos(yaw) * X
            n = math.sqrt(dx * dx + dy * dy + dz * dz)
            dx /= n
            dy /= n
            dz /= n
            t = 20.0
            v = -1.0
            for s in range(420):
                x, y, z = ex + dx * t, ey + dy * t, ez + dz * t
                g = at(top if t > 45 else h, x, y)
                if z < g:
                    v = t if g > 0.4 else -t
                    break
                if z <= 0:
                    v = -t
                    break
                if z > 1900 or t > 14000:
                    break
                t += max(3.0, (z - g) * 0.55, t * 0.004)
            o[r, c] = v
    return o


def sun(decl, hour):
    """Azimuth from north and height, in degrees, for a declination and the hour of solar time."""
    d, H, p = math.radians(decl), math.radians(15 * (hour - 12)), math.radians(62.1)
    s = math.sin(p) * math.sin(d) + math.cos(p) * math.cos(d) * math.cos(H)
    return (180 + math.degrees(math.atan2(math.sin(H), math.cos(H) * math.sin(p) - math.tan(d) * math.cos(p)))) % 360, math.degrees(
        math.asin(s)
    )


@njit(parallel=True, fastmath=True)
def lit(top, X, Y, Z, sx, sy, sz):
    o = np.empty(X.size, np.float32)
    for q in prange(X.size):
        t = 25.0
        v = 1.0
        for s in range(300):
            z = Z[q] + 3 + sz * t
            if z > 1950 or t > 16000:
                break
            g = z - at(top, X[q] + sx * t, Y[q] + sy * t)
            if g < 0:
                v = 0.0
                break
            t += max(8.0, g * 0.6, t * 0.006)
        o[q] = v
    return o


if __name__ == "__main__":
    for name in sys.argv[1:]:
        v = json.loads((HERE / "views.json").read_text())[name]
        W, H = 320, 180
        f = math.tan(math.radians(v["fov"] / 2))
        ya, pr = math.radians(v["yaw"]), math.radians(v["pitch"])
        ex, ey, ez = v["eye"]
        D = look(top, h, ex, ey, ez, ya, pr, f, W, H)
        yy, xx = np.mgrid[0:H, 0:W]
        X = (2 * (xx + 0.5) / W - 1) * f
        Yv = (1 - 2 * (yy + 0.5) / H) * f * H / W
        fx = math.cos(pr) - Yv * math.sin(pr)
        d = np.stack([math.cos(ya) * fx + math.sin(ya) * X, math.sin(ya) * fx - math.cos(ya) * X, math.sin(pr) + Yv * math.cos(pr)], -1)
        d /= np.linalg.norm(d, axis=-1, keepdims=True)
        t = np.abs(D)
        px, py, pz = ex + d[..., 0] * t, ey + d[..., 1] * t, ez + d[..., 2] * t
        r_, c_ = np.clip((Y0 - py) / STEP, 0, h.shape[0] - 1).astype(int), np.clip((px + X0) / STEP, 0, h.shape[1] - 1).astype(int)
        N = np.stack([-gx[r_, c_], gy[r_, c_], np.ones_like(px)], -1) / L[r_, c_][..., None]
        sheet = Image.new("RGB", ((W + 4) * 5, (H + 4) * 4), "#fff")
        land = D > 0
        suns = [
            (dec, hr)
            for dec in (22, 10)
            for hr in ((5, 7, 8.5, 10, 11.5, 13, 14.5, 16, 17.5, 20) if dec == 22 else (7, 8, 9, 10.5, 12, 13.5, 15, 16, 17, 17.8))
        ]
        for m, (dec, hr) in enumerate(suns):
            az, el = sun(dec, hr)
            a, e = math.radians(az), math.radians(max(el, 0.5))
            sv = np.array([math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)])
            S = lit(top, px.ravel().astype("float32"), py.ravel().astype("float32"), pz.ravel().astype("float32"), *sv).reshape(H, W)
            li = np.clip((N * sv).sum(-1), 0, 1) * S
            w = np.array([1, 0.72 + 0.28 * min(1, el / 30), 0.42 + 0.58 * min(1, el / 40)])
            col = rgb[r_, c_] * (0.30 * np.array([0.8, 0.95, 1.15]) + 1.9 * li[..., None] * w) * 3.0
            ha = 1 - np.exp(-t / 14000)[..., None]
            col = col * (1 - ha) + np.array([0.45, 0.55, 0.68]) * ha
            col[D < -1.5] = [0.09, 0.20, 0.24]
            col[D == -1] = np.array([0.66, 0.78, 0.92]) * w**0.6
            im = Image.fromarray((np.clip(col, 0, 1) ** 0.6 * 255).astype("uint8"))
            dv = (az - (90 - v["yaw"]) + 540) % 360 - 180
            ImageDraw.Draw(im).text((5, 4), f"[{az:.0f}, {el:.0f}]  {dv:+.0f} from view, lit {S[land].mean() * 100:.0f}%", fill="#fff")
            sheet.paste(im, ((m % 5) * (W + 4), (m // 5) * (H + 4)))
        sheet.save(WORK / f"suns-{name}.png")
        print(WORK / f"suns-{name}.png")
