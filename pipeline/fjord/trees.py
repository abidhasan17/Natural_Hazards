"""
Step 3. Trees of a Norwegian fjord as geometry, in meters: every shoot of needles and every leaf is a small piece of surface, so light falls
through the crowns and they throw real shadows. Each maker returns corner points, faces of four, and per face: wood or leaf, a shade
from 0 to 1, and how far out on the twig it sits.
"""

import numpy as np


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


class Tree:
    def __init__(self, seed):
        self.r = np.random.default_rng(seed)
        self.V, self.F, self.A, self.n = [], [], [], 0

    def add(self, V, F, kind, shade, tip):
        k = len(F)
        self.V.append(V.reshape(-1, 3))
        self.F.append(F.reshape(-1, 4) + self.n)
        self.n += V.size // 3
        self.A.append(np.column_stack([np.broadcast_to(kind, k), np.broadcast_to(shade, k), np.broadcast_to(tip, k)]))

    def tube(self, P, R, sides=6, shade=0.5):
        """A limb through the points P with the radii R."""
        P = np.asarray(P, float)
        R = np.asarray(R, float)
        n = len(P)
        D = unit(np.gradient(P, axis=0))
        a = unit(np.cross(D, [0.31, 0.95, 0.07]))
        b = np.cross(D, a)
        t = np.arange(sides) / sides * 6.28318
        ring = P[:, None] + (np.cos(t)[None, :, None] * a[:, None] + np.sin(t)[None, :, None] * b[:, None]) * R[:, None, None]
        i = np.arange(n - 1)[:, None] * sides
        j = np.arange(sides)[None]
        k = (j + 1) % sides
        F = np.stack([i + j, i + k, i + sides + k, i + sides + j], -1).reshape(-1, 4)
        self.add(ring, F, 0, shade, np.repeat(np.linspace(0, 1, n - 1), sides))

    def blades(self, base, axis, side, length, width, shade, tip, kind=1):
        """Many small rhombs at once: from `base` along `axis`, as wide as `width` along `side`."""
        n = len(base)
        L = np.broadcast_to(length, n)[:, None]
        W = np.broadcast_to(width, n)[:, None] * 0.5
        m = base + axis * L * 0.45
        V = np.stack([base, m + side * W, base + axis * L, m - side * W], 1)
        self.add(V, np.arange(4 * n).reshape(-1, 4), kind, shade, tip)

    def done(self):
        return np.concatenate(self.V).astype("float32"), np.concatenate(self.F).astype("int32"), np.concatenate(self.A).astype("float32")


def curve(p, d, L, n, bend, r, wob=0.0):
    """A twig: starts at p towards d, turns by `bend` along its way."""
    s = np.linspace(0, 1, n)[:, None]
    w = np.cumsum(r.normal(size=(n, 3)) * wob, 0) if wob else 0
    return p + d * s * L + np.asarray(bend) * (s**2) * L + w * L * s


def spruce(seed, H=22.0, wide=3.2, bare=1.2, ragged=0.10, droop=0.32, dense=1.0):
    t = Tree(seed)
    r = t.r
    z = np.linspace(0, H, 34)
    lean = r.normal(size=2) * 0.012 * H
    T = np.column_stack([lean[0] * (z / H) ** 2, lean[1] * (z / H) ** 2, z])
    rad = 0.0098 * H * (1 - z / H) ** 0.9 + 0.012
    rad[0] *= 1.45
    rad[1] *= 1.1
    t.tube(T, rad, 9, 0.45)
    at = lambda q: np.array([np.interp(q, z, T[:, 0]), np.interp(q, z, T[:, 1]), q])
    q = bare
    k = 0
    B, X, S, L, W, C, E = [], [], [], [], [], [], []
    while q < H - 0.35:
        f = (q - bare) / (H - bare)
        Lm = wide * (1 - f) ** 0.86 * (0.55 + 0.45 * min(1, (f + 0.02) * 9)) + 0.22
        n = r.integers(7, 11) if f < 0.9 else 6
        for j in range(n):
            if r.random() < ragged:
                continue
            a = 6.28318 * (j / n + 0.61803 * k) + r.normal() * 0.25
            l = Lm * r.uniform(0.62, 1.16)
            up = 0.62 * f**1.6 - 0.10 - 0.10 * (1 - f)
            d = unit(np.array([np.cos(a), np.sin(a), up])[None])[0]
            dr = droop * (1 - f) ** 0.7 * r.uniform(0.6, 1.3)
            P = curve(at(q + r.normal() * 0.10), d, l, 9, [0, 0, -dr], r, 0.004)
            P[:, 2] += 0.16 * l * (np.linspace(0, 1, 9) ** 5) * (1 - f)
            t.tube(P, np.linspace(0.010 + 0.0075 * l, 0.003, 9), 4, 0.3)
            s = np.linspace(0, 1, 9)
            m = max(4, int(l / 0.080 * dense))
            u = np.linspace(0.10, 1.0, m)
            c = np.column_stack([np.interp(u, s, P[:, i]) for i in range(3)])
            ax = unit(np.column_stack([np.interp(u, s, np.gradient(P[:, i])) for i in range(3)]))
            sd = unit(np.cross(ax, [0, 0, 1.0]))
            for g in (-1, 1):  # side twigs, longest in the middle, hanging the more the lower the branch
                tl = (0.46 * l * (1 - u) ** 0.80 * (0.5 + 0.5 * np.minimum(1, u * 4)) + 0.15) * r.uniform(0.6, 1.25, m)
                td = unit(sd * g + ax * 0.75 + np.column_stack([np.zeros((m, 2)), -0.18 - 0.75 * dr * r.uniform(0.3, 1.5, m)]))
                kn = np.maximum(1, (tl / 0.115).astype(int))
                i = np.repeat(np.arange(m), kn)
                o = np.concatenate([np.arange(v) for v in kn]) * 0.115
                b = c[i] + td[i] * o[:, None]
                b[:, 2] -= 0.55 * dr * o**2 / np.maximum(tl[i], 0.1)
                far = (o + 0.115) / np.maximum(tl[i], 0.115)
                B.append(b + r.normal(size=b.shape) * 0.010)
                X.append(unit(td[i] + r.normal(size=b.shape) * 0.16))
                L.append(np.full(len(b), 0.150) * r.uniform(0.8, 1.2, len(b)))
                E.append(np.clip(0.55 * far + 0.45 * u[i], 0, 1))
            B.append(c)
            X.append(ax)
            L.append(np.full(m, 0.16))
            E.append(u)
        q += r.uniform(0.27, 0.44) * (1 - 0.40 * f)
        k += 1
    b, x, l, e = np.concatenate(B), np.concatenate(X), np.concatenate(L), np.concatenate(E)
    s1 = unit(np.cross(x, unit(r.normal(size=x.shape) * 0.35 + [0, 0, 1.0])))
    s2 = np.cross(x, s1)
    sh = np.clip(0.5 + r.normal(size=len(b)) * 0.18, 0, 1)
    t.blades(b, x, s1, l, 0.058, sh, e)
    t.blades(b, x, unit(s2 + s1 * 0.4), l, 0.046, sh, e)
    return t.done()


def pine(seed, H=17.0, crown=0.46, wide=3.0):
    t = Tree(seed)
    r = t.r
    z = np.linspace(0, H * 0.96, 26)
    w = np.cumsum(r.normal(size=(26, 2)) * 0.020, 0) * H * 0.10
    T = np.column_stack([w, z])
    rad = 0.0125 * H * (1 - 0.86 * z / H) ** 1.1 + 0.01
    rad[0] *= 1.4
    t.tube(T, rad, 9, 0.5)
    s = np.linspace(0, 1, 26)
    tufts, dirs = [], []
    for k in range(int(46 * (1 - crown) / 0.54)):
        f = (k + r.random()) / 46 * 0.54 / (1 - crown)
        q = crown + (1 - crown) * f * 0.98
        a = 2.39996 * k + r.normal() * 0.4
        l = wide * (1 - 0.70 * f**2.4) * r.uniform(0.45, 1.1)
        d = unit(np.array([np.cos(a), np.sin(a), 0.10 + 0.6 * f + r.normal() * 0.12])[None])[0]
        p = np.array([np.interp(q, s, T[:, i]) for i in range(3)])
        P = curve(p, d, l, 8, [0, 0, 0.12], r, 0.020)
        t.tube(P, np.linspace(0.018 + 0.016 * l, 0.008, 8), 5, 0.55)
        for j in range(int(5 + 4.6 * l)):
            u = r.uniform(0.38, 1) ** 0.75
            c = np.array([np.interp(u, np.linspace(0, 1, 8), P[:, i]) for i in range(3)])
            e = unit((d * 0.5 + r.normal(size=3) * [0.85, 0.85, 0.35] + [0, 0, 0.35])[None])[0]
            tl = r.uniform(0.18, 0.62) * (0.6 + 0.2 * l)
            Q = curve(c, e, tl, 4, [0, 0, 0.18], r, 0.02)
            t.tube(Q, [0.010, 0.008, 0.006, 0.004], 3, 0.4)
            for v in r.uniform(0.45, 1.05, 4):
                tufts.append(Q[0] + (Q[-1] - Q[0]) * v + r.normal(size=3) * 0.05)
                dirs.append(e)
    C, D = np.array(tufts), np.array(dirs)
    m = 42
    b = np.repeat(C, m, 0)
    x = unit(np.repeat(D, m, 0) * 0.55 + r.normal(size=(len(b), 3)) + [0, 0, 0.35])
    sd = unit(np.cross(x, r.normal(size=x.shape)))
    t.blades(
        b + x * 0.015,
        x,
        sd,
        0.115 * r.uniform(0.7, 1.25, len(b)),
        0.0125,
        np.clip(np.repeat(r.normal(0.5, 0.16, len(C)), m) + r.normal(size=len(b)) * 0.08, 0, 1),
        np.repeat(r.random(len(C)), m),
    )
    return t.done()


def birch(seed, H=12.0, wide=2.6, base=0.18, leaves=62000, leaf=0.066, stems=1, hang=0.28):
    t = Tree(seed)
    r = t.r
    ends = []
    for q in range(stems):
        a0 = r.uniform(0, 6.28)
        lean = np.array([np.cos(a0), np.sin(a0)]) * (0.05 if stems == 1 else 0.22) * H
        h = H * r.uniform(0.86, 1.0)
        z = np.linspace(0, h, 24)
        s = z / h
        w = np.cumsum(r.normal(size=(24, 2)) * 0.012, 0) * H * 0.12
        T = np.column_stack([lean[None] * (s[:, None] ** 1.3) + w, z])
        rad = 0.0088 * H * (1 - s) ** 0.95 + 0.006
        rad[0] *= 1.35
        t.tube(T, rad / stems**0.4, 8, 0.8)
        nb = int(58 / stems**0.6)
        for k in range(nb):
            f = base + (0.99 - base) * (k + r.random()) / nb
            a = 2.39996 * k + r.normal() * 0.4
            g = (f - base) / (1 - base)
            l = wide * (0.32 + 1.0 * np.sin(np.pi * np.clip(g * 0.86 + 0.13, 0, 1)) ** 0.8 * 0.80) * r.uniform(0.6, 1.12)
            d = unit(np.array([np.cos(a), np.sin(a), 0.85 - 0.25 * (1 - g) + r.normal() * 0.12])[None])[0]
            p = np.array([np.interp(f, s, T[:, i]) for i in range(3)])
            P = curve(p, d, l, 9, [0, 0, -hang], r, 0.022)
            t.tube(P, np.linspace(0.008 + 0.0085 * l, 0.003, 9), 4, 0.35)
            for j in range(int(5 + 6 * l)):
                u = r.uniform(0.22, 1)
                c = np.array([np.interp(u, np.linspace(0, 1, 9), P[:, i]) for i in range(3)])
                e = unit((d * 0.6 + r.normal(size=3) * [0.9, 0.9, 0.5])[None])[0]
                tl = r.uniform(0.25, 0.85) * (0.5 + 0.25 * l)
                Q = curve(c, e, tl, 6, [0, 0, -0.85 * r.uniform(0.3, 1.2)], r, 0.03)
                t.tube(Q, np.linspace(0.006, 0.002, 6), 3, 0.3)
                ends.append(Q)
    E = np.array(ends)
    i = r.integers(0, len(E), leaves)
    u = r.uniform(0.05, 1.0, leaves) * 5
    k = np.minimum(u.astype(int), 4)
    g = (u - k)[:, None]
    c = E[i, k] * (1 - g) + E[i, k + 1] * g + r.normal(size=(leaves, 3)) * 0.062
    x = unit(r.normal(size=(leaves, 3)) * [1, 1, 0.7] + [0, 0, -0.55])
    nrm = unit(r.normal(size=(leaves, 3)) * 0.75 + [0, 0, 1.0])
    sd = unit(np.cross(x, nrm))
    sz = leaf * r.uniform(0.7, 1.25, leaves)
    t.blades(c, x, sd, sz * 1.25, sz, np.clip(0.5 + r.normal(size=leaves) * 0.18, 0, 1), u / 5)
    return t.done()


def shrub(seed, H=1.7, n=9000):
    return birch(seed, H, 0.75, 0.02, n, 0.058, 6, 0.10)


def snag(seed, H=13.0):
    t = Tree(seed)
    r = t.r
    z = np.linspace(0, H, 20)
    T = np.column_stack([np.cumsum(r.normal(size=(20, 2)) * 0.02, 0) * H * 0.08, z])
    t.tube(T, 0.013 * H * (1 - 0.8 * z / H) + 0.01, 8, 0.75)
    s = np.linspace(0, 1, 20)
    for k in range(26):
        f = r.uniform(0.25, 0.97)
        a = r.uniform(0, 6.28)
        p = np.array([np.interp(f, s, T[:, i]) for i in range(3)])
        l = r.uniform(0.3, 1.7) * (1.2 - f)
        P = curve(p, unit(np.array([np.cos(a), np.sin(a), 0.2])[None])[0], l, 5, [0, 0, -0.2], r, 0.03)
        t.tube(P, np.linspace(0.03, 0.006, 5), 4, 0.7)
    return t.done()


KINDS = {
    "spruce1": lambda: spruce(1),
    "spruce2": lambda: spruce(2, 25, 2.7, 1.8, 0.16, 0.42),
    "spruce3": lambda: spruce(3, 17, 3.0, 0.5, 0.08, 0.26),
    "spruce4": lambda: spruce(4, 11, 2.3, 0.2, 0.08, 0.18),
    "pine1": lambda: pine(5),
    "pine2": lambda: pine(6, 14, 0.36, 3.5),
    "birch1": lambda: birch(7),
    "birch2": lambda: birch(8, 9.5, 2.5, 0.10, 56000, 0.066, 3),
    "birch3": lambda: birch(9, 14, 2.9, 0.25, 74000, 0.066),
    "alder": lambda: birch(10, 10, 3.0, 0.08, 52000, 0.082, 2, 0.12),
    "shrub1": lambda: shrub(11),
    "shrub2": lambda: shrub(12, 2.4, 13000),
    "snag": lambda: snag(13),
}
if __name__ == "__main__":
    import time, sys
    from multiprocessing import Pool
    from paths import WORK

    t = time.time()

    def one(k):
        return k, KINDS[k]()

    with Pool(4) as p:
        R = p.map(one, KINDS, 1)
    np.savez(WORK / "trees.npz", **{f"{k}_{n}": a for k, q in R for n, a in zip("VFA", q)})
    print({k: len(q[1]) for k, q in R}, round(time.time() - t, 1), "s")
