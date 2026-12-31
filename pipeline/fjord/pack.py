"""Step 5. Turns the renders of a view into the files the page loads: python pack.py NAME...
Light layers as logarithms in 8 bits, log(1 + 80 x) / log(1 + 80 top), so that shadows keep their detail: the land (sun, sky, lightning) with the water left black, and at half the size what the water mirrors,
filled in behind trees and shores so that the waves can bend it. Then distances and masks, low clouds, and where the sun reaches the water.
"""

import sys, json, math, os
from blend import load
from paths import HERE, OUT, RENDERS
import numpy as np
from PIL import Image
from scipy import ndimage as nd


def webp(a, path, q, **k):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype("uint8")).save(path, quality=q, method=6, **k)
    return os.path.getsize(path)


def fill(a, w):
    """Push and pull: where the weight is small the color comes from ever wider surroundings."""
    if min(a.shape[:2]) < 3:
        s = max(w.sum(), 1e-6)
        return np.broadcast_to((a * w).sum((0, 1)) / s, a.shape).copy()
    h, b = a.shape[0] // 2 * 2, a.shape[1] // 2 * 2
    q = lambda x: x[:h, :b].reshape(h // 2, 2, b // 2, 2, -1).sum((1, 3))
    lw = q(w)
    la = q(a * w) / np.maximum(lw, 1e-6)
    up = fill(la, np.minimum(lw, 1))
    up = np.stack(
        [
            nd.zoom(up[..., i], (a.shape[0] / up.shape[0], a.shape[1] / up.shape[1]), order=1, mode="nearest", grid_mode=True)
            for i in range(a.shape[2])
        ],
        -1,
    )[: a.shape[0], : a.shape[1]]
    return a * w + up * (1 - w)


def mend(a, spots):
    """Where the mesh shows a comb at the edge of a near ridge: smooth it along the edge. Each spot: left, top, right, bottom as shares, then how far to blur down and across, in pixels of the full picture."""
    h, w = a.shape[:2]
    k = h / 1440
    for x0, y0, x1, y1, down, across in spots:
        i0, i1, j0, j1 = int(y0 * h), int(y1 * h), int(x0 * w), int(x1 * w)
        f = max(2, int(14 * k))
        m = np.zeros((h, w), "float32")
        m[i0:i1, j0:j1] = 1
        box = (slice(max(0, i0 - 4 * f), i1 + 4 * f), slice(max(0, j0 - 4 * f), j1 + 4 * f))
        q = nd.gaussian_filter(m[box], f)[..., None]
        a = a.copy()
        a[box] = a[box] * (1 - q) + nd.gaussian_filter(a[box], (down * k, across * k, 0), mode="nearest") * q
    return a


def pack(name, dest):
    import clouds as K, skies, suns as SUN

    v = json.loads((HERE / "views.json").read_text())[name]
    get = lambda k: load(str(RENDERS / f"{name}-{k}.exr"))
    S, Y = get("sun"), get("sky")
    flash = (RENDERS / f"{name}-flash.exr").exists()
    B = get("flash") if flash else Y[::2, ::2] * 0.5
    mirror = [get("msun"), get("msky"), get("mflash") if flash else get("msky")[::2, ::2] * 0.5]
    M, D = get("mask"), get("dist")[..., 0] * 10000
    S, Y, B = (mend(a, v.get("mend", [])) for a in (S, Y, B))
    H, W = S.shape[:2]
    os.makedirs(dest, exist_ok=True)
    g = np.clip(M[..., 0], 0, 1)
    size = {}
    # bright sky spills a little light over its surroundings, as in every lens
    glare = np.minimum(np.maximum(Y - 2.0, 0), 60)
    Y = Y + sum(k * nd.gaussian_filter(glare, (H * r, H * r, 0)) for k, r in ((0.10, 0.006), (0.05, 0.022), (0.03, 0.075)))
    out = []
    for m in mirror:
        z = (m.shape[0] / H, m.shape[1] / W)
        gm = nd.zoom(nd.uniform_filter(g, max(1, round(1 / z[0]))), z, order=1, mode="nearest", grid_mode=True)[
            : m.shape[0], : m.shape[1], None
        ]
        ok = np.clip((gm - 0.25) / 0.5, 0, 1)
        out.append(fill(m / np.maximum(gm, 0.2), ok))
    top = lambda a, p=99.93: float(max(0.2, min(9, np.percentile(a.max(-1), p))))
    sc, ms = [top(S), top(Y), top(B)], [top(a) for a in out]
    rng = np.random.default_rng(1)
    dither = (rng.random((H, W, 1)) - 0.5) / 255
    enc = lambda a, k: np.log1p(np.clip(a, 0, k) * 80) / math.log1p(k * 80) + dither[: a.shape[0], : a.shape[1]]
    crisp = lambda e: e + 0.45 * (e - nd.gaussian_filter(e, (0.9, 0.9, 0)))  # the denoiser softens a little, this gives it back
    # small: everything at half the size. tall: for phones held upright, the part around the focus, 40 % of the width at the full size
    for q in ("small", "tall"):
        os.makedirs(f"{dest}/{q}", exist_ok=True)
    c0 = int(round(min(0.6, max(0, v.get("focus", 0.5) - 0.2)) * W / 8)) * 8
    cw = int(round(0.4 * W / 8)) * 8
    part = lambda a: a[:, c0 * a.shape[1] // W : (c0 + cw) * a.shape[1] // W]
    tall = 0
    less = lambda a: a[: a.shape[0] // 2 * 2, : a.shape[1] // 2 * 2].reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, -1).mean((1, 3))
    tiny = 0
    for k, a, m, q in zip(("sun", "sky", "bolt", "msun", "msky", "mbolt"), (S, Y, B, *out), (*sc, *ms), (94, 94, 86, 90, 90, 86)):
        e = enc(a, m)
        size[k] = webp(crisp(e) if k in ("sun", "sky") else e, f"{dest}/{name}-{k}.webp", q)
        tiny += webp(enc(less(a), m), f"{dest}/small/{name}-{k}.webp", q - 4)
        tall += webp(part(crisp(e) if k in ("sun", "sky") else e), f"{dest}/tall/{name}-{k}.webp", q - 6)
    sky = (D < 1) | (M[..., 2] > 0.9)
    near, far = float(np.percentile(D[~sky], 0.05)) * 0.95, float(D[~sky].max()) * 1.02
    d = np.where(sky, 1.0, np.clip(np.log(np.maximum(D, near) / near) / math.log(far / near), 0, 1) * 0.98)
    facts = lambda d, g, b: np.stack([np.round(d * 255) / 255, np.round(g * 31) / 31, np.round(np.clip(b, 0, 1) * 15) / 15], -1)
    size["data"] = webp(facts(d, g, M[..., 1]), f"{dest}/{name}-data.webp", 100, lossless=True)
    tiny += webp(
        facts(d[::2, ::2], less(g[..., None])[..., 0], less(M[..., 1:2])[..., 0]), f"{dest}/small/{name}-data.webp", 100, lossless=True
    )
    tall += webp(part(facts(d, g, M[..., 1])), f"{dest}/tall/{name}-data.webp", 100, lossless=True)
    # low clouds between the mountains, worked out against the real distances; and the shadow of the mountains on the water
    f = math.tan(math.radians(v["fov"] / 2))
    h, w = H // 2, W // 2
    yy, xx = np.mgrid[0:h, 0:w]
    X, Yv = (xx + 0.5 - w / 2) / (w / 2) * f, -(yy + 0.5 - h / 2) / (w / 2) * f
    ya, pi = math.radians(v["yaw"]), math.radians(v["pitch"])
    F3 = np.array([math.cos(ya) * math.cos(pi), math.sin(ya) * math.cos(pi), math.sin(pi)])
    R = np.array([math.sin(ya), -math.cos(ya), 0])
    U = np.array([-math.cos(ya) * math.sin(pi), -math.sin(ya) * math.sin(pi), math.cos(pi)])
    r = R * X[..., None] + U * Yv[..., None] + F3
    r /= np.linalg.norm(r, axis=-1, keepdims=True)
    r = r.reshape(-1, 3)
    T = np.where(sky, 1e9, D)[::2, ::2][:h, :w].ravel()
    az, el = map(math.radians, v["sun"])
    sv = (math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el))
    mi = v.get("low", [230, 760, 0.42, 2600, 0.50, 0.0045])
    zero = np.zeros(3)
    eye = np.array(v["eye"], float)
    if mi:
        o = K.march(
            *K.tables(),
            eye,
            r[:, 0],
            r[:, 1],
            r[:, 2],
            T,
            *mi,
            *sv,
            np.ones(3),
            zero,
            zero,
            np.array([0, 0, 0, 0.0]),
            72,
            rng.random(h * w).astype("float32"),
        )
        al, li = 1 - o[:, 3], o[:, 0]
    else:
        al = li = np.zeros(h * w)
    t = np.where(r[:, 2] < -1e-3, eye[2] / np.maximum(-r[:, 2], 1e-3), 0)
    sea = (t > 0) & (t < 15000)
    on = np.zeros(h * w, "float32")
    on[sea] = SUN.lit(
        SUN.top,
        *(np.asarray(q, "float32") for q in (eye[0] + r[sea, 0] * t[sea], eye[1] + r[sea, 1] * t[sea], np.full(sea.sum(), 0.5))),
        *sv,
    )
    al, li, on = (
        nd.gaussian_filter(al.reshape(h, w), 1.2),
        nd.gaussian_filter(li.reshape(h, w), 1.2),
        nd.gaussian_filter(on.reshape(h, w), 1.5),
    )
    mist = np.stack([al, np.clip(li * 0.8, 0, 1), on], -1)
    size["mist"] = webp(mist, f"{dest}/{name}-mist.webp", 86)
    tiny += webp(less(mist), f"{dest}/small/{name}-mist.webp", 84)
    tall += webp(part(mist), f"{dest}/tall/{name}-mist.webp", 86)
    P = np.load(RENDERS / f"{name}-pano.npy")
    ph = P.shape[0]
    low = P[ph // 2 - int(ph * 0.05) : ph // 2 - int(ph * 0.012)]
    c = ((ya * -1 + math.pi / 2 + math.pi) / (2 * math.pi) * P.shape[1]) % P.shape[1]
    cols = (np.arange(-300, 300) * P.shape[1] // 4096 + int(c)) % P.shape[1]
    air = np.median(low[:, cols].reshape(-1, 3), 0)
    sunc = skies.direct(v["sun"][1])
    # exposure: the middle tones of land and sky together land at the same brightness in every view, dusk stays a little darker
    lum = (S + Y)[g < 0.5] @ [0.2126, 0.7152, 0.0722]
    mid = float(np.exp(np.log(np.maximum(lum, 1e-4)).mean()))
    key = 0.21
    expose = float(np.clip((key / mid) ** 0.72, 0.6, 2.3)) * v.get("expose", 1.0)
    J = f"{dest}/views.json"
    A = json.load(open(J)) if os.path.exists(J) else {}
    A[name] = {
        "w": W,
        "h": H,
        "tall": [round(c0 / W, 5), round((c0 + cw) / W, 5)],
        "eye": v["eye"],
        "yaw": v["yaw"],
        "pitch": v["pitch"],
        "fov": v["fov"],
        "sunDir": [round(q, 4) for q in sv],
        "sunColor": [round(float(q / sunc.max()), 3) for q in sunc],
        "scale": [round(math.log1p(q * 80), 4) for q in sc],
        "mscale": [round(math.log1p(q * 80), 4) for q in ms],
        "reach": [round(near, 1), round(far, 1)],
        "air": [round(float(q), 3) for q in air],
        "expose": round(expose, 3),
        **{k: v[k] for k in ("focus", "middle", "haze", "glint", "mist", "deep", "word", "phone", "wind", "snow") if k in v},
    }
    json.dump(A, open(J, "w"), indent=1)
    print(
        name,
        {k: q // 1024 for k, q in size.items()},
        "in all",
        sum(size.values()) // 1024,
        "KB, small",
        tiny // 1024,
        "KB, tall",
        tall // 1024,
        "KB; scale",
        A[name]["scale"],
        "mirror",
        A[name]["mscale"],
        "air",
        A[name]["air"],
        "expose",
        A[name]["expose"],
    )


if __name__ == "__main__":
    for n in sys.argv[1:]:
        pack(n, str(OUT))
