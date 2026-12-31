"""
Clouds as volumes: density from noise, sunlight followed through them step by step, light that bounces inside (three rounds, each softer),
and the blue of the sky from all sides. skies.py uses march() for the whole sky, pack.py for low clouds between the mountains.
"""

import numpy as np, math
from numba import njit, prange


@njit(parallel=True, fastmath=True)
def _table(n, seed, kind, freq):
    """A cube of noise that repeats: 0 billows (inverted cells), 1 smooth."""
    o = np.empty((n, n, n), np.float32)

    def h(i, j, k, s):
        v = ((i % freq) * 374761393 + (j % freq) * 668265263 + (k % freq) * 1440662683 + s * 1274126177) & 0xFFFFFFFF
        v = ((v ^ (v >> 13)) * 1103515245) & 0xFFFFFFFF
        return (v ^ (v >> 16)) & 0xFFFFFFFF

    for a in prange(n):
        for b in range(n):
            for c in range(n):
                x, y, z = a * freq / n, b * freq / n, c * freq / n
                i, j, k = int(x), int(y), int(z)
                u, v, w = x - i, y - j, z - k
                if kind == 0:
                    best = 9.0
                    for di in (-1, 0, 1):
                        for dj in (-1, 0, 1):
                            for dk in (-1, 0, 1):
                                q = h(i + di, j + dj, k + dk, seed)
                                dx, dy, dz = (
                                    di + (q & 1023) / 1023.0 - u,
                                    dj + ((q >> 10) & 1023) / 1023.0 - v,
                                    dk + ((q >> 20) & 1023) / 1023.0 - w,
                                )
                                best = min(best, dx * dx + dy * dy + dz * dz)
                    o[a, b, c] = 1.0 - min(1.0, math.sqrt(best))
                else:
                    p, r, s = u * u * u * (u * (u * 6 - 15) + 10), v * v * v * (v * (v * 6 - 15) + 10), w * w * w * (w * (w * 6 - 15) + 10)
                    t = 0.0
                    for di in (0, 1):
                        for dj in (0, 1):
                            for dk in (0, 1):
                                q = h(i + di, j + dj, k + dk, seed)
                                t += (
                                    (p if di else 1 - p)
                                    * (r if dj else 1 - r)
                                    * (s if dk else 1 - s)
                                    * (
                                        ((q & 1023) / 511.5 - 1) * (u - di)
                                        + (((q >> 10) & 1023) / 511.5 - 1) * (v - dj)
                                        + (((q >> 20) & 1023) / 511.5 - 1) * (w - dk)
                                    )
                                )
                    o[a, b, c] = t * 0.75 + 0.5
    return o


def tables(n=128):
    per = sum(_table(n, s, 1, f) * a for s, f, a in ((1, 4, 0.5), (2, 8, 0.28), (3, 16, 0.15), (4, 32, 0.07)))
    wor = _table(n, 5, 0, 5) * 0.55 + _table(n, 6, 0, 11) * 0.30 + _table(n, 7, 0, 23) * 0.15
    per = (per - per.min()) / (per.max() - per.min())
    wor = (wor - wor.min()) / (wor.max() - wor.min())
    base = np.clip((per - (wor - 1) * 0.0) * 0.45 + wor * 0.55, 0, 1)
    base = (base - base.min()) / (base.max() - base.min())
    fine = _table(64, 8, 0, 6) * 0.6 + _table(64, 9, 0, 13) * 0.4
    return base.astype("float32"), ((fine - fine.min()) / (fine.max() - fine.min())).astype("float32"), per.astype("float32")


@njit(fastmath=True, inline="always")
def tex(T, x, y, z):
    n = T.shape[0]
    x, y, z = (x - math.floor(x)) * n, (y - math.floor(y)) * n, (z - math.floor(z)) * n
    i, j, k = int(x) % n, int(y) % n, int(z) % n
    u, v, w = x - int(x), y - int(y), z - int(z)
    a, b, c = (i + 1) % n, (j + 1) % n, (k + 1) % n
    return ((T[i, j, k] * (1 - u) + T[a, j, k] * u) * (1 - v) + (T[i, b, k] * (1 - u) + T[a, b, k] * u) * v) * (1 - w) + (
        (T[i, j, c] * (1 - u) + T[a, j, c] * u) * (1 - v) + (T[i, b, c] * (1 - u) + T[a, b, c] * u) * v
    ) * w


@njit(fastmath=True, inline="always")
def dens(B, F, S, x, y, z, lo, hi, cover, size, fluff):
    """Cloud water at a place, 0 outside. Flat bases, heaped tops."""
    if z <= lo or z >= hi:
        return 0.0
    f = (z - lo) / (hi - lo)
    wide = tex(S, x / (size * 6.1) + 0.13, y / (size * 6.1) + 0.37, 0.21)
    c = cover + (wide - 0.5) * 1.15
    prof = min(1.0, f / 0.10) * min(1.0, max(0.0, (1.0 - f) / 0.75)) ** 0.6
    b = tex(B, x / size, y / size, z / (size * 0.72))
    d = b * prof - (1.0 - c)
    if d <= 0:
        return 0.0
    e = tex(F, x / (size * 0.135) + 0.4 * f, y / (size * 0.135), z / (size * 0.135))
    d = d - (1.0 - e) * fluff * (1.0 - min(1.0, d * 2.4))
    return max(0.0, d) * (0.35 + 0.9 * f)


@njit(parallel=True, fastmath=True)
def march(B, F, S, O, Dx, Dy, Dz, tmax, lo, hi, cover, size, fluff, sigma, sx, sy, sz, sunc, amb, low, haze, steps, own):
    """Along every line of sight: light gathered in the cloud and how much shows through."""
    n = Dx.size
    out = np.empty((n, 4), np.float32)
    for q in prange(n):
        dx, dy, dz = Dx[q], Dy[q], Dz[q]
        far = tmax[q]
        if abs(dz) < 1e-5:
            dz = 1e-5
        a, b = (lo - O[2]) / dz, (hi - O[2]) / dz
        t0, t1 = max(0.0, min(a, b)), min(far, max(a, b))
        r = g = bl = 0.0
        T = 1.0
        dist = 0.0
        wt = 0.0
        if t1 > t0 and t0 < 60000.0:
            t1 = min(t1, t0 + 26000.0)
            m = steps
            st = (t1 - t0) / m
            t = t0 + st * own[q]
            mu = dx * sx + dy * sy + dz * sz
            ph = 0.72 * (1 - 0.64) / (1 + 0.64 - 1.6 * mu) ** 1.5 + 0.28 * (1 - 0.09) / (1 + 0.09 + 0.6 * mu) ** 1.5
            ph2 = 0.75 * (1 - 0.16) / (1 + 0.16 - 0.8 * mu) ** 1.5 + 0.25
            for i in range(m):
                x, y, z = O[0] + dx * t, O[1] + dy * t, O[2] + dz * t
                d = dens(B, F, S, x, y, z, lo, hi, cover, size, fluff)
                if d > 0:
                    od = 0.0
                    l = size * 0.012
                    for j in range(7):
                        l2 = l * (j + 0.5) * (1 + 0.55 * j)
                        od += dens(B, F, S, x + sx * l2, y + sy * l2, z + sz * l2, lo, hi, cover, size, fluff) * l * (1 + 1.1 * j)
                    od *= sigma
                    f = (z - lo) / (hi - lo)
                    s1 = math.exp(-od) * ph + 0.50 * math.exp(-od * 0.36) * ph2 + 0.26 * math.exp(-od * 0.12)
                    a1 = 0.35 + 0.65 * f
                    ext = d * sigma * st
                    A = 1 - math.exp(-ext)
                    w = T * A
                    r += w * (sunc[0] * s1 + amb[0] * a1 + low[0] * (1 - a1))
                    g += w * (sunc[1] * s1 + amb[1] * a1 + low[1] * (1 - a1))
                    bl += w * (sunc[2] * s1 + amb[2] * a1 + low[2] * (1 - a1))
                    dist += w * t
                    wt += w
                    T *= 1 - A
                    if T < 0.008:
                        T = 0.0
                        break
                t += st
        if wt > 0:
            k = 1 - math.exp(-haze[3] * dist / wt)
            r, g, bl = r * (1 - k) + haze[0] * k * (1 - T), g * (1 - k) + haze[1] * k * (1 - T), bl * (1 - k) + haze[2] * k * (1 - T)
        out[q, 0], out[q, 1], out[q, 2], out[q, 3] = r, g, bl, T
    return out
