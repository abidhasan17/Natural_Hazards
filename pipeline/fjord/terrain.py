"""The ground as seen from one place: a mesh whose cells are about one pixel wide everywhere, with rock that has cracks, blocks and ledges."""

import numpy as np, math
from numba import njit, prange
from scipy import ndimage as nd
from paths import WORK

M = np.load(WORK / "maps.npz")
STEP = float(M["step"])
X0, Y0 = 880 * STEP, 760 * STEP  # my coordinates: meters east and north of the corner that the page's fjord uses, so y is -z there
HS = nd.spline_filter(M["h"].astype("float64"), 3)


def grid(x, y):
    x, y = np.atleast_1d(x), np.atleast_1d(y)
    return (Y0 - y) / STEP, (x + X0) / STEP


def height(x, y):
    return nd.map_coordinates(HS, grid(x, y), order=3, mode="nearest", prefilter=False)


def of(name, x, y, order=1, c=None):
    a = M[name] if c is None else M[name][..., c]
    return nd.map_coordinates(a.astype("float32"), grid(x, y), order=order, mode="nearest")


RGB = [M["rgb"][..., i] for i in range(3)]


@njit(fastmath=True, inline="always")
def h3(i, j, k, s):
    n = (i * 374761393 + j * 668265263 + k * 1440662683 + s * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1103515245) & 0xFFFFFFFF
    return (n ^ (n >> 16)) & 0xFFFFFFFF


@njit(parallel=True, fastmath=True)
def noise(x, y, z, seed):
    """Smooth noise in space, about -1 to 1."""
    o = np.empty(x.size, np.float32)
    for q in prange(x.size):
        i, j, k = int(math.floor(x[q])), int(math.floor(y[q])), int(math.floor(z[q]))
        u, v, w = x[q] - i, y[q] - j, z[q] - k
        a, b, c = u * u * u * (u * (u * 6 - 15) + 10), v * v * v * (v * (v * 6 - 15) + 10), w * w * w * (w * (w * 6 - 15) + 10)
        t = 0.0
        for di in (0, 1):
            for dj in (0, 1):
                for dk in (0, 1):
                    n = h3(i + di, j + dj, k + dk, seed)
                    gx = ((n & 1023) / 511.5) - 1.0
                    gy = (((n >> 10) & 1023) / 511.5) - 1.0
                    gz = (((n >> 20) & 1023) / 511.5) - 1.0
                    t += (
                        (a if di else 1 - a) * (b if dj else 1 - b) * (c if dk else 1 - c) * (gx * (u - di) + gy * (v - dj) + gz * (w - dk))
                    )
        o[q] = t * 1.45
    return o


@njit(parallel=True, fastmath=True)
def blocks(x, y, z, seed):
    """Broken rock: distance to the nearest crack between irregular blocks, and a number of its own for each block."""
    e, own = np.empty(x.size, np.float32), np.empty(x.size, np.float32)
    for q in prange(x.size):
        i, j, k = int(math.floor(x[q])), int(math.floor(y[q])), int(math.floor(z[q]))
        f1 = f2 = 9.0
        best = 0
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                for dk in (-1, 0, 1):
                    n = h3(i + di, j + dj, k + dk, seed)
                    dx = i + di + (n & 1023) / 1023.0 - x[q]
                    dy = j + dj + ((n >> 10) & 1023) / 1023.0 - y[q]
                    dz = k + dk + ((n >> 20) & 1023) / 1023.0 - z[q]
                    d = max(abs(dx), abs(dy)) * 0.55 + 0.45 * math.sqrt(dx * dx + dy * dy + dz * dz) + 0.25 * abs(dz)
                    if d < f1:
                        f2 = f1
                        f1 = d
                        best = n
                    elif d < f2:
                        f2 = d
        e[q] = f2 - f1
        own[q] = (best & 4095) / 4095.0
    return e, own


@njit(fastmath=True, inline="always")
def plane(n, bx, by, bz):
    """The plane a block shows: one of three sets of joints, a little off, a step in or out."""
    c = (n >> 7) % 10
    n = (n * 1103515245 + 12345) & 0xFFFFFFFF
    n = (n ^ (n >> 15)) & 0xFFFFFFFF
    g1, g2, g3, st = (
        ((n & 255) / 127.5 - 1) * 0.22,
        (((n >> 8) & 255) / 127.5 - 1) * 0.22,
        (((n >> 16) & 255) / 127.5 - 1) * 0.22,
        ((n >> 24) & 255) / 127.5 - 1,
    )
    if c < 5:
        g1 += 0.95
        g2 += 0.25
        g3 -= 0.55
    elif c < 8:
        g1 -= 0.60
        g2 += 0.70
        g3 -= 0.70
    else:
        g1 += 0.10
        g2 -= 0.30
        g3 += 1.05
    return 0.30 * st + 0.95 * (g1 * bx + g2 * by + g3 * bz)


@njit(parallel=True, fastmath=True)
def facets(x, y, z, seed, soft):
    """Rock breaks along a few parallel sets of joints. Gives height (about -1 to 1), distance to the block's edge, and a number for the block. `soft`: width of the edge in block sizes, one number a point, so that the mesh can follow it."""
    o, e, own = np.empty(x.size, np.float32), np.empty(x.size, np.float32), np.empty(x.size, np.float32)
    for q in prange(x.size):
        i, j, k = int(math.floor(x[q])), int(math.floor(y[q])), int(math.floor(z[q]))
        f1 = f2 = 99.0
        n1 = n2 = 0
        ax = ay = az = bx = by = bz = 0.0
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                for dk in (-1, 0, 1):
                    n = h3(i + di, j + dj, k + dk, seed)
                    dx = x[q] - (i + di + (n & 1023) / 1023.0)
                    dy = y[q] - (j + dj + ((n >> 10) & 1023) / 1023.0)
                    dz = z[q] - (k + dk + ((n >> 20) & 1023) / 1023.0)
                    d = dx * dx + dy * dy + dz * dz
                    if d < f1:
                        f2 = f1
                        n2 = n1
                        bx, by, bz = ax, ay, az
                        f1 = d
                        n1 = n
                        ax, ay, az = dx, dy, dz
                    elif d < f2:
                        f2 = d
                        n2 = n
                        bx, by, bz = dx, dy, dz
        g = math.sqrt(f2) - math.sqrt(f1)
        w = min(1.0, g / soft[q])
        w = 0.5 + 0.5 * w * w * (3 - 2 * w)
        o[q] = w * plane(n1, ax, ay, az) + (1 - w) * plane(n2, bx, by, bz)
        e[q] = g
        own[q] = w * ((n1 & 4095) / 4095.0) + (1 - w) * ((n2 & 4095) / 4095.0)
    return o, e, own


def fbm(x, y, z, octaves, seed, gain=0.5):
    t, a, s, k = np.zeros(x.size, "float32"), 1.0, 0.0, 1.0
    for o in range(octaves):
        t += a * noise(x * k, y * k, z * k, seed + o)
        s += a
        a *= gain
        k *= 2.03
    return t / s


ramp = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


def view_mesh(eye, yaw, hfov, pitch, width, height_px, vfov, near=40.0, far=15500.0, cell=1.25, margin=1.10):
    """Rows of points along lines of sight. Each line has the same number of points, put where the picture needs them: many on slopes that face the camera, few where nothing is seen."""
    half = math.radians(hfov / 2) * margin
    na = int(width * margin / cell)
    az = np.linspace(-half, half, na) + yaw
    px = math.radians(vfov) / height_px
    r = np.geomspace(near, far, 3000)
    X = eye[0] + np.outer(np.cos(az), r)
    Y = eye[1] + np.outer(np.sin(az), r)
    Zs = np.maximum(height(X.ravel(), Y.ravel()).reshape(X.shape), -2.0)
    e = np.arctan2(Zs - eye[2], r[None])
    top = np.maximum.accumulate(e, 1)
    hid = e < top - 3 * px
    de = np.abs(np.diff(e, axis=1)) / px
    dr = np.diff(np.log(r))[None] / 0.011
    w = np.where(hid[:, 1:], 0.10 * de + 0.25 * dr, np.sqrt((de / cell) ** 2 + dr**2))
    water = (Zs[:, 1:] < -1) & (Zs[:, :-1] < -1)
    w = np.where(water, 0.03 * dr, w)
    w = nd.gaussian_filter(w, (5, 1.0))
    c = np.concatenate([np.zeros((na, 1)), np.cumsum(w, 1)], 1)
    m = int(np.clip(np.percentile(c[:, -1], 97), 700, 2100))
    R = np.empty((na, m))
    t = np.linspace(0, 1, m)
    for i in range(na):
        R[i] = np.interp(t * c[i, -1], c[i], r)
    R = nd.gaussian_filter(R, (1.2, 0))
    return az, R


def ground(eye, az, R, detail=1.0, winter=0.0):
    """Points of the mesh with rock detail, colors and roughness."""
    na, m = R.shape
    x = (eye[0] + np.cos(az)[:, None] * R).ravel()
    y = (eye[1] + np.sin(az)[:, None] * R).ravel()
    d = R.ravel()
    z = height(x, y)
    e = 3.0
    gx = (height(x + e, y) - height(x - e, y)) / (2 * e)
    gy = (height(x, y + e) - height(x, y - e)) / (2 * e)
    l = np.sqrt(gx * gx + gy * gy + 1)
    nx, ny, nz = -gx / l, -gy / l, 1 / l
    slope = np.hypot(gx, gy)
    green, snow, wood = of("green", x, y), of("snow", x, y), of("wood", x, y)
    snow = np.maximum(snow, winter * ramp(1.9, 1.0, slope))
    steep = ramp(0.75, 1.35, slope)
    bare = np.clip(1 - green + 0.55 * steep, 0, 1) * (1 - 0.8 * snow)
    rock = (
        np.clip(np.maximum(ramp(0.35, 0.75, bare), ramp(1.25, 1.75, slope)), 0, 1)
        * (z > -1)
        * (1 - 0.80 * np.clip(wood * 1.3, 0, 1) * ramp(2.1, 1.5, slope))
    )
    Z2 = z.reshape(na, m)
    gap = np.maximum(d * (az[1] - az[0]), nd.uniform_filter(np.hypot(np.gradient(R, axis=1), np.gradient(Z2, axis=1)), (3, 5)).ravel())
    L = lambda s: ramp(1.4, 3.1, s / gap)  # detail of size s meters fades where the points of the mesh stand too far apart for it
    # gneiss: buttresses and gullies that run down the wall; slabs and blocks as tilted planes in four sizes, taller than wide, that lie a little askew
    warp = 5.0 * noise(x / 37, y / 37, z / 37, 25)
    big = fbm(x / 95, y / 95, z / 340, 4, 11, 0.55)
    rib = 1 - np.abs(fbm(x / 41, y / 41, z / 210, 3, 17)) * 2.4
    mid = fbm(x / 23, y / 23, z / 17, 3, 21, 0.55)
    u, v_, w_ = 0.83 * x + 0.36 * z, 0.80 * y - 0.22 * z, z + 0.16 * x + 0.11 * y
    px = d * (az[1] - az[0]) * 2.4
    so = lambda size, least: np.clip(px / size, least, 0.8).astype("float32")
    d1, e1, o1 = facets((u + warp) / 46, (v_ + warp) / 46, w_ / 88, 31, so(46, 0.07))
    d2, e2, o2 = facets((u + warp) / 17, (v_ - warp) / 17, (w_ + warp) / 27, 32, so(17, 0.10))
    d3, e3, o3 = facets(u / 6.4, v_ / 6.4, w_ / 8.2, 33, so(6.4, 0.12))
    d4, e4, o4 = facets(u / 2.4, v_ / 2.4, w_ / 2.7, 34, so(2.4, 0.15))
    step = (w_ + 2 * warp + 20 * big) / 52.0
    saw = step - np.floor(step)
    ledge = ramp(0.0, 0.11, saw) * ramp(1.0, 0.45, saw)
    shelf = ramp(-0.15, 0.45, noise(x / 130, y / 130, z / 95, 37))
    worn = ramp(0.45, -0.25, noise(x / 160, y / 160, z / 160, 38))  # where the ice polished the wall only the large slabs show
    D = (
        rock
        * (0.30 + 0.70 * steep)
        * (
            15.0 * big
            + 7.0 * (rib - 0.6)
            + 7.5 * d1 * L(40)
            + 2.3 * (0.35 + 0.65 * worn) * d2 * L(15)
            + (0.25 + 0.75 * worn) * (1.15 * d3 * L(5) + 0.42 * d4 * L(2))
            + 0.8 * mid * L(9)
            + 5.5 * shelf * (ledge - 0.45)
        )
    )
    f1 = ramp(0.0, 0.05, e1)
    f2 = 1 - (1 - ramp(0.0, 0.07, e2)) * (0.3 + 0.7 * worn)
    f3 = 1 - (1 - ramp(0.0, 0.10, e3)) * worn
    fine = fbm(x / 2.6, y / 2.6, z / 1.9, 3, 51) * L(1.2)
    s1, s2 = blocks(x / 6.5, y / 6.5, z / 6.5, 63)
    field = ramp(-0.05, 0.40, noise(x / 60, y / 60, z / 60, 64) + 0.25 * noise(x / 17, y / 17, z / 17, 65))
    stones = ramp(0.10, 0.55, s1) * (s2 > 0.62) * field * L(3) * (1 - np.clip(wood * 1.4, 0, 1))
    D += rock * 0.42 * fine + (1 - rock) * (z > 0.5) * (2.0 * fbm(x / 26, y / 26, z / 26, 4, 61, 0.55) + 0.22 * fine + stones * 1.5) * (
        1 - 0.8 * snow
    )
    shore = ramp(0.5, 5.0, z)
    D *= (0.25 + 0.75 * shore) * detail
    X, Y, Zz = x + nx * D, y + ny * D, z + nz * D
    # how level the detailed surface is, for moss, grass and snow on ledges
    P = np.stack([X, Y, Zz], -1).reshape(na, m, 3)
    a = np.gradient(P, axis=0)
    b = np.gradient(P, axis=1)
    N = np.cross(b, a)
    N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
    flat = np.abs(N[..., 2]).ravel()
    lie = ramp(0.42, 0.70, flat)
    col = np.stack([nd.map_coordinates(c, grid(x, y), order=1, mode="nearest") for c in RGB], -1)
    lum = col.mean(-1, keepdims=True)
    stone = np.clip(0.42 * col**0.9 + 0.58 * np.array([0.100, 0.097, 0.091]), 0.035, 0.24)
    tone = 1 + 0.30 * mid + 0.45 * fine + 0.30 * big + 0.42 * (o1 - 0.5) + 0.34 * (o2 - 0.5) + 0.30 * (o3 - 0.5) * L(5)
    run = noise((x + 2 * mid) / 4.2, (y + 2 * mid) / 4.2, z / 75, 71) * 0.6 + noise(x / 12, y / 12, z / 160, 72) * 0.6
    stain = ramp(0.12, 0.55, run + 0.25 * big) * steep
    rust = ramp(0.05, 0.55, noise(x / 48, y / 48, z / 80, 73) + 0.35 * run)[:, None]
    stone = stone * (1 - 0.45 * rust) + 0.45 * rust * np.array([0.150, 0.112, 0.074])
    stone = (
        stone
        * tone[:, None]
        * (1 - 0.78 * stain[:, None])
        * (0.62 + 0.38 * f1[:, None])
        * (1 - 0.38 * L(9)[:, None] * (1 - f2[:, None]))
        * (1 - 0.30 * L(4)[:, None] * (1 - f3[:, None]))
    )
    lichen = ramp(0.25, 0.6, noise(x / 1.7, y / 1.7, z / 1.7, 81)) * 0.35
    stone = stone * (1 - lichen[:, None]) + lichen[:, None] * np.array([0.145, 0.150, 0.095])
    patch = fbm(x / 7, y / 7, z / 7, 3, 91)
    moss = np.array([0.040, 0.060, 0.018]) * (1 + 0.5 * patch[:, None]) + np.array([0.035, 0.030, 0.008]) * ramp(0.1, 0.5, patch)[:, None]
    wide = fbm(x / 31, y / 31, z / 31, 4, 95, 0.6)
    heath = np.clip(col, 0.012, 0.30) * (1 + 0.55 * patch[:, None] + 0.45 * wide[:, None] + 0.25 * fine[:, None])
    heath = (
        heath * (1 - 0.55 * ramp(0.05, 0.40, patch - wide)[:, None])
        + np.array([0.030, 0.034, 0.014]) * 0.55 * ramp(0.05, 0.40, patch - wide)[:, None]
    )
    heath = heath * (1 - stones[:, None]) + stones[:, None] * np.clip(
        np.array([0.150, 0.145, 0.130]) * (1 + 0.6 * fine[:, None]), 0.04, 0.3
    )
    floor = np.array([0.017, 0.024, 0.010]) * (1 + 0.4 * patch[:, None])
    soft = heath * (1 - wood[:, None]) + floor * wood[:, None]
    grow = np.clip(lie * np.clip(green * 1.6 + 0.45, 0, 1) + 0.45 * green * ramp(-0.1, 0.4, patch), 0, 1) * ramp(1100, 700, z)
    onrock = stone * (1 - 0.85 * grow[:, None]) + moss * 0.85 * grow[:, None]
    col = soft * (1 - rock[:, None]) + onrock * rock[:, None]
    sn = np.clip(snow * 1.35 + 0.35 * (patch + fine) - 0.12, 0, 1) * ramp(0.35, 0.60, flat)
    sn = np.maximum(sn, winter * ramp(0.42, 0.62, flat + 0.12 * patch))
    sn = ramp(0.35, 0.65, sn)[:, None]
    col = col * (1 - sn) + sn * np.array([0.80, 0.83, 0.86])
    wetb = ramp(2.4, 1.1, Zz)[:, None] * (Zz > -3)[:, None]
    pale = (ramp(1.8, 2.6, Zz) * ramp(5.5, 3.2, Zz) * rock)[:, None]
    col = col * (1 + 0.12 * pale)
    col = col * (1 - 0.82 * wetb) + 0.82 * wetb * np.array([0.022, 0.022, 0.016])
    rough = np.clip(0.97 - 0.22 * stain * rock - 0.45 * wetb[:, 0], 0.3, 1)
    j = np.arange(na - 1)[:, None] * m
    i = np.arange(m - 1)[None]
    F = np.stack([j + i, j + m + i, j + m + i + 1, j + i + 1], -1).reshape(-1, 4)
    keep = (Zz[F] > -2.5).any(1)
    global LEDGE
    g_ = np.random.default_rng(8).random(len(X))
    area = (d * (az[1] - az[0])) * np.maximum(np.abs(np.gradient(R, axis=1)).ravel(), 0.2)
    q_ = (
        (rock * steep > 0.45)
        & (flat > 0.60)
        & (Zz > 4)
        & (Zz < 760)
        & (d < 2600)
        & (g_ < area * np.clip(green * 1.5 + 0.12, 0, 1) / 34.0 * (1 - snow))
    )
    LEDGE = np.column_stack([X[q_], Y[q_], Zz[q_]])
    return np.stack([X, Y, Zz], -1), F[keep], np.clip(col, 0.004, 0.9), rough


LEDGE = np.zeros((0, 3))


def around(eye, yaw, hfov, far=15000.0, step=4):
    """The rest of the land, coarse: it throws shadows into the picture and shows in the water."""
    h = M["h"][::step, ::step]
    r, c = np.indices(h.shape)
    x = c * step * STEP - X0
    y = Y0 - r * step * STEP
    m = h.shape[1]
    i = (np.arange(h.shape[0] - 1)[:, None] * m + np.arange(m - 1)[None]).ravel()
    F = np.stack([i, i + m, i + m + 1, i + 1], -1)
    a = np.angle(np.exp(1j * (np.arctan2(y - eye[1], x - eye[0]) - yaw)))
    d = np.hypot(x - eye[0], y - eye[1])
    inside = ((np.abs(a) < math.radians(hfov / 2) * 1.05) & (d < far)).ravel()
    keep = ~inside[F].any(1) & (h.ravel()[F] > -5).any(1)
    col = M["rgb"][::step, ::step].reshape(-1, 3) * (1 - 0.55 * M["wood"][::step, ::step].reshape(-1, 1))
    return np.stack([x.ravel(), y.ravel(), h.ravel() - 3.0], -1), F[keep], np.clip(col, 0.01, 0.8)


def trees(eye, yaw, hfov, reach=5200.0, gap=3.9, seed=5):
    """Where trees stand: in the satellite's forest, within the picture and a little beside it. Farther away fewer and larger ones."""
    r = np.random.default_rng(seed)
    out = []
    for r0, r1, g, big in ((0, 1500, gap, 1.0), (1500, 3000, gap * 1.35, 1.14), (3000, reach, gap * 2.0, 1.45)):
        if r1 <= r0:
            continue
        n = int(2 * r1 / g)
        u = (np.arange(n) - n / 2) * g
        x, y = np.meshgrid(u, u)
        x, y = (x + r.uniform(-0.48, 0.48, x.shape) * g).ravel(), (y + r.uniform(-0.48, 0.48, y.shape) * g).ravel()
        d = np.hypot(x, y)
        a = np.angle(np.exp(1j * (np.arctan2(y, x) - yaw)))
        k = (d >= r0) & (d < r1) & ((np.abs(a) < math.radians(hfov / 2) * 1.08) | (d < 260)) & (d > 25)
        x, y, d = x[k] + eye[0], y[k] + eye[1], d[k]
        w = of("wood", x, y)
        z = height(x, y)
        e = 4.0
        s = np.hypot(height(x + e, y) - height(x - e, y), height(x, y + e) - height(x, y - e)) / (2 * e)
        q = r.random(len(x))
        k = (z > 1.2) & (q < w * np.clip((2.3 - s) / 0.9, 0.05, 1))
        x, y, z, s, w = x[k], y[k], z[k], s[k], w[k]
        out.append(np.column_stack([x, y, z, s, w, np.full(len(x), big), r.random((len(x), 4))]))
    return np.concatenate(out)
